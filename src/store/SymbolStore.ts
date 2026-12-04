import type { TDraft } from "@/core"
import { generateKeyBetween } from "@/core"
import type { TBaseSymbol } from "@/symbol"

/**
 * Where a symbol sits relative to its neighbours, for {@link SymbolStore.changeOrder}.
 * @group Store
 */
export type TSymbolOrder = "first" | "last" | "forward" | "backward"

/**
 * The document's records, keyed by id and kept in stacking order.
 *
 * The order is each record's own `index`, a fractional index: records are listed by ascending
 * `index`, ties broken by `id`. A record that arrives without one is given one on top of the others;
 * one that comes with an index (an undo, another user's change) goes back exactly where it was.
 *
 * Generic on purpose: the constraint is {@link TBaseSymbol} because that is the type carrying `id`,
 * so the same store serves the full `TSymbol` union and any narrower record set.
 *
 * The store hands out **the records themselves**, never copies. Callers read them; to change one,
 * ask for a draft and commit it back.
 * @group Store
 */
export class SymbolStore<T extends TBaseSymbol> {
  #records = new Map<string, T>()
  /** The ids in stacking order, kept sorted on every write so that listing stays a single pass. */
  #ordered: string[] = []
  /** The highest index ever placed: a new record goes after it, without scanning the document. */
  #lastIndex: string | null = null
  #version = 0
  #indexes = new WeakMap<(record: T) => string[], { version: number; byKey: Map<string, T[]> }>()

  /**
   * Bumped by every change to the document. Lets a derived value — a cache, an index, an in-flight
   * export — tell whether what it was computed from is still current.
   */
  get version(): number {
    return this.#version
  }

  get size(): number {
    return this.#records.size
  }

  /** The records in stacking order, the last on top. */
  list(): T[] {
    return this.#ordered.map((id) => this.#records.get(id)!)
  }

  /**
   * The records grouped by whatever keys `selector` claims for each of them, memoized against
   * {@link version} so a caller on a hot path can ask every frame and only pay when the document
   * actually changed.
   *
   * `selector` must be a stable reference — a module-level or field-held function, not an inline
   * closure — because it is the cache key. An inline arrow is a new key on every call and would
   * recompute every time, which is the cost this exists to remove.
   */
  listBy(selector: (record: T) => string[]): ReadonlyMap<string, T[]> {
    const cached = this.#indexes.get(selector)
    if (cached?.version === this.#version) {
      return cached.byKey
    }
    const byKey = new Map<string, T[]>()
    for (const record of this.list()) {
      for (const key of selector(record)) {
        const bucket = byKey.get(key)
        if (bucket) {
          bucket.push(record)
        } else {
          byKey.set(key, [record])
        }
      }
    }
    this.#indexes.set(selector, { version: this.#version, byKey })
    return byKey
  }

  get(id: string): T | undefined {
    return this.#records.get(id)
  }

  has(id: string): boolean {
    return this.#records.has(id)
  }

  /**
   * Adds a record, on top of the others unless it comes with an `index`. The index is written into
   * the record itself — the store takes ownership of what it is given, as freezing it already does —
   * so whoever kept a reference (the history) restores it to the same place; a frozen record is copied.
   */
  add(record: T): void {
    if (this.#records.has(record.id)) {
      throw new Error(`Symbol id already exist: ${record.id}`)
    }
    this.#place(this.#withIndex(record, () => generateKeyBetween(this.#lastIndex, null)))
    this.#bump()
  }

  /**
   * Replaces the record stored under `record.id`. Unknown ids are ignored rather than inserted, so a
   * stale caller cannot resurrect a deleted symbol.
   */
  update(record: T, markDirty = true): void {
    const current = this.#records.get(record.id)
    if (!current) {
      return
    }
    const updated = this.#withIndex(record, () => current.index ?? generateKeyBetween(this.#lastIndex, null))
    if (updated.index === current.index) {
      this.#records.set(updated.id, this.#freeze(updated))
    } else {
      this.#unplace(current.id)
      this.#place(updated)
    }
    if (markDirty) {
      this.#bump()
    }
  }

  /**
   * A mutable copy of the committed record, yours to change until you {@link commit} it.
   *
   * The copy is what makes the contract honest: the stored record is handed to readers as-is, so
   * mutating it in place would change what every other reader sees, mid-frame and without a version
   * bump. Ask for a draft, change it, commit it.
   */
  draft(id: string): TDraft<T> | undefined {
    const record = this.#records.get(id)
    return record ? (structuredClone(record) as TDraft<T>) : undefined
  }

  /**
   * A draft whose top level alone is copied: every nested value is the committed one, still frozen.
   *
   * For a change that only reassigns top-level fields — a transform composes a new `transform`
   * matrix and touches nothing else. {@link draft} copies the whole record, pointers included, and
   * {@link commit} then re-freezes all of it; on a 4419-stroke drag that was ~200 ms for a matrix.
   * Here the copy is a spread and the commit freezes only what was reassigned.
   *
   * Reassign, never mutate in place: a nested value is shared with the committed record, so writing
   * into it throws rather than silently changing what every reader holds.
   */
  draftShallow(id: string): TDraft<T> | undefined {
    const record = this.#records.get(id)
    return record ? ({ ...record } as TDraft<T>) : undefined
  }

  /** Stores a draft back under its own id, in the position the record already held. */
  commit(draft: TDraft<T>, markDirty = true): void {
    this.update(draft as T, markDirty)
  }

  /**
   * Swaps one record for several, in the position the original held: those without an index are
   * placed, in turn, between the original and the record above it.
   */
  replace(id: string, records: T[]): void {
    const original = this.#records.get(id)
    if (!original) {
      return
    }
    const above = this.#records.get(this.#ordered[this.#ordered.indexOf(id) + 1])
    let previous = original.index ?? null
    this.#unplace(id)
    records.forEach((r) => {
      const placed = this.#withIndex(r, () => this.#keyBetween(previous, above?.index ?? null))
      previous = placed.index ?? previous
      this.#place(placed)
    })
    this.#bump()
  }

  remove(id: string): void {
    if (this.#records.has(id)) {
      this.#unplace(id)
      this.#bump()
    }
  }

  /**
   * Moves a record within the stacking order by giving it a new `index`, between its new neighbours.
   * The record is replaced, not changed in place: the one before the move stays as it was, which is
   * what the history records as `before`.
   */
  changeOrder(id: string, position: TSymbolOrder): void {
    const record = this.#records.get(id)
    const bounds = this.#neighboursFor(this.#ordered.indexOf(id), position)
    if (!record || !bounds) {
      return
    }
    this.#unplace(id)
    this.#place({ ...record, index: this.#keyBetween(bounds[0], bounds[1]) })
    this.#bump()
  }

  clear(): void {
    this.#records.clear()
    this.#ordered = []
    this.#lastIndex = null
    this.#bump()
  }

  /** The indexes a record at `from` must fall between to reach `position`; undefined if it is already there. */
  #neighboursFor(from: number, position: TSymbolOrder): [string | null, string | null] | undefined {
    const last = this.#ordered.length - 1
    const indexAt = (i: number): string | null => this.#records.get(this.#ordered[i])?.index ?? null
    if (from === -1 || ((position === "first" || position === "backward") && from === 0)) {
      return undefined
    }
    if ((position === "last" || position === "forward") && from === last) {
      return undefined
    }
    return {
      first: [null, indexAt(0)],
      last: [indexAt(last), null],
      forward: [indexAt(from + 1), from + 2 <= last ? indexAt(from + 2) : null],
      backward: [from >= 2 ? indexAt(from - 2) : null, indexAt(from - 1)],
    }[position] as [string | null, string | null]
  }

  /**
   * A key between two others. Two users can give two records the same index at once; no key fits
   * between equal ones, so the record then goes right after the lower one.
   */
  #keyBetween(lower: string | null, upper: string | null): string {
    return lower !== null && upper !== null && lower >= upper
      ? generateKeyBetween(lower, null)
      : generateKeyBetween(lower, upper)
  }

  /** The record with an index: its own, or `makeIndex()` written into it — into a copy if it is frozen. */
  #withIndex(record: T, makeIndex: () => string): T {
    if (record.index !== undefined) {
      return record
    }
    const index = makeIndex()
    if (Object.isFrozen(record)) {
      return { ...record, index }
    }
    record.index = index
    return record
  }

  /** Stores an indexed record and inserts its id where its index sorts. */
  #place(record: T): void {
    this.#records.set(record.id, this.#freeze(record))
    this.#ordered.splice(this.#sortedPosition(record), 0, record.id)
    if (record.index !== undefined && (this.#lastIndex === null || record.index > this.#lastIndex)) {
      this.#lastIndex = record.index
    }
  }

  #unplace(id: string): void {
    this.#records.delete(id)
    this.#ordered.splice(this.#ordered.indexOf(id), 1)
  }

  /** Binary search over the ordered ids, by index then id. */
  #sortedPosition(record: T): number {
    let low = 0
    let high = this.#ordered.length
    while (low < high) {
      const mid = (low + high) >> 1
      if (this.#comesBefore(this.#records.get(this.#ordered[mid])!, record)) {
        low = mid + 1
      } else {
        high = mid
      }
    }
    return low
  }

  #comesBefore(a: T, b: T): boolean {
    const ai = a.index ?? ""
    const bi = b.index ?? ""
    return ai < bi || (ai === bi && a.id < b.id)
  }

  #bump(): void {
    this.#version++
  }

  /**
   * Freezes a record on the way in, deeply.
   *
   * This is what lets {@link list} and {@link get} hand out the stored records themselves instead of
   * copying the whole document on every read: a caller cannot corrupt what it was given. The cost is
   * paid once per commit rather than once per read, and reads outnumber commits by a wide margin.
   */
  #freeze<TValue>(value: TValue): TValue {
    if (value === null || typeof value !== "object" || Object.isFrozen(value)) {
      return value
    }
    Object.freeze(value)
    for (const key of Object.getOwnPropertyNames(value)) {
      this.#freeze((value as Record<string, unknown>)[key])
    }
    return value
  }
}
