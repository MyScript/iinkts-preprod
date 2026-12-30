import { isDeepEqualIgnoring } from "@/core"
import type { IIModel } from "@/model"
import type { TStroke, TSymbol } from "@/symbol"
import { extractStrokes } from "@/symbol"

import { AbstractDiffHistoryManager } from "./AbstractDiffHistoryManager"
import type { THistoryEvent } from "./AbstractHistoryStack"
import type { THistoryConfiguration } from "./HistoryConfiguration"

/**
 * A math variable's value before and after one step. `undefined` means the variable had no value.
 *
 * Keyed by the block's strokes, not by its `jiixBlockId`: the backend names blocks, and a block
 * whose strokes are erased then restored by undo/redo comes back under a new name. No stroke means
 * a global variable.
 *
 * @group History
 */
export type TIIHistoryVariableChange = {
  strokeIds: string[]
  name: string
  before?: number
  after?: number
}

/**
 * @group History
 */
export type TIIHistoryChanges = {
  /**
   * Values set on the backend, which keeps them nowhere in the document: without this, undoing a
   * block away and redoing it back lost the value it had been given.
   */
  variables?: TIIHistoryVariableChange[]
  added?: TSymbol[]
  /**
   * A before/after pair, and the only way a change to an existing symbol is recorded.
   *
   * `matrix`/`translate`/`rotate`/`scale` and `style` used to sit alongside this, each describing a
   * change by its parameters — a delta, an angle, a colour — so undo could re-derive the old state
   * by applying an inverse. None is needed any more: a transform writes to `symbol.transform` and a
   * restyle to `symbol.style`, both part of the record, so the record *is* the state. Restoring it
   * is exact by construction, where inverting a parameter was arithmetic that could drift — and,
   * for a scale's `1 / scaleX`, could be `Infinity` or ignore the origin it was taken about.
   *
   * A list of pairs, not two parallel lists: `{ oldSymbols, newSymbols }` let the two fall out of
   * step, and a length mismatch silently paired the wrong symbols together on undo. Here the
   * pairing is the type.
   *
   * `before`/`after` rather than `old`/`new`: `new` reads as the operator wherever it appears, and
   * these two words are the ones the rest of this code already uses for a snapshot and its result.
   *
   * Several sources can contribute to a single undoable step — a transform records both the symbols
   * dragged and the connected edges recomputed from them — so append with {@link appendUpdated}
   * rather than assigning.
   */
  updated?: {
    before: TSymbol
    after: TSymbol
  }[]
  erased?: TSymbol[]
  replaced?: {
    oldSymbols: TSymbol[]
    newSymbols: TSymbol[]
  }
}

/**
 * @group History
 * @remarks detail of `CanvasEventName.CHANGES_COMMITTED`: one step of the document, the
 * changes an action, an undo or a redo has just applied. An object rather than the changes alone,
 * so that what comes with them can grow without breaking a listener.
 */
export type TIIChangesCommitted = {
  changes: TIIHistoryChanges
}

/**
 * @group History
 * @remarks the canvas events {@link IIHistoryManager} uses; `CanvasEvent` satisfies it.
 */
export type TIIHistoryEvent = THistoryEvent & {
  emitChangesCommitted(commit: TIIChangesCommitted): void
}

/**
 * @group History
 * @remarks used to send messages to the backend on undo or redo
 */
export type TIIHistoryBackendChanges = {
  added?: TStroke[]
  erased?: TStroke[]
  replaced?: {
    oldStrokes: TStroke[]
    newStrokes: TStroke[]
  }
}

/**
 * Appends before/after pairs to `changes.updated`, creating the list if absent.
 *
 * Appending rather than assigning, because one undoable step can gather symbols from more than one
 * source: a transform records the symbols that were dragged *and* the connected edges recomputed
 * from their new position. Assigning `changes.updated` twice dropped the first set silently, which
 * is the mistake this exists to make impossible.
 *
 * @group History
 */
export function appendUpdated(changes: TIIHistoryChanges, pairs: { before: TSymbol; after: TSymbol }[]): void {
  if (!pairs.length) {
    return
  }
  ;(changes.updated ??= []).push(...pairs)
}

/** The changes of a step without what it did to the symbol `id` */
function withoutSymbol(changes: TIIHistoryChanges, id: string): TIIHistoryChanges {
  const isOther = (symbol: TSymbol): boolean => symbol.id !== id
  return {
    ...changes,
    ...(changes.added && { added: changes.added.filter(isOther) }),
    ...(changes.erased && { erased: changes.erased.filter(isOther) }),
    ...(changes.updated && { updated: changes.updated.filter(({ before }) => isOther(before)) }),
  }
}

/** Fields the server never receives: a change to them alone is not replayed on the backend. */
const CLIENT_ONLY_FIELDS = ["groupId", "index", "locked", "modificationDate"]

function changesWhatTheServerSees({ before, after }: { before: TSymbol; after: TSymbol }): boolean {
  return !isDeepEqualIgnoring(before, after, CLIENT_ONLY_FIELDS)
}

/**
 * @group History
 * @remarks converts symbol-level history changes into the stroke-level format the backend
 * understands, so undo/redo can be replayed as a fallback list of explicit modifications.
 */
export function extractIIBackendChanges(changes: TIIHistoryChanges): TIIHistoryBackendChanges {
  const backendChanges: TIIHistoryBackendChanges = {}
  backendChanges.added = extractStrokes(changes.added)
  backendChanges.erased = extractStrokes(changes.erased)

  const seenByServer = changes.updated?.filter(changesWhatTheServerSees)
  const oldStrokes = extractStrokes(seenByServer?.map((pair) => pair.before)).concat(
    extractStrokes(changes.replaced?.oldSymbols)
  )
  const newStrokes = extractStrokes(seenByServer?.map((pair) => pair.after)).concat(
    extractStrokes(changes.replaced?.newSymbols)
  )
  if (oldStrokes.length && newStrokes.length) {
    backendChanges.replaced = {
      oldStrokes,
      newStrokes,
    }
  } else {
    backendChanges.added.push(...newStrokes)
    backendChanges.erased.push(...oldStrokes)
  }

  return backendChanges
}

/**
 * @group History
 */
export class IIHistoryManager extends AbstractDiffHistoryManager<TIIHistoryChanges> {
  #liveModel?: IIModel
  declare event: TIIHistoryEvent

  constructor(configuration: THistoryConfiguration, event: TIIHistoryEvent) {
    super(configuration, event)
  }

  /**
   * Records one step and tells the canvas it is committed. Every caller pushes once the document
   * already holds the change, so a listener reading the model sees the state the changes lead to.
   * Undo and redo are announced by {@link announceStep} instead: the canvas applies them after taking
   * them from here.
   */
  push(changes: TIIHistoryChanges): void {
    super.push(changes)
    if (!this.isChangesEmpty(changes)) {
      this.event.emitChangesCommitted({ changes })
    }
  }

  /**
   * Moves without announcing it: the document does not hold the changes yet, so `context.empty`
   * would tell its previous state. The canvas applies them, then calls {@link announceStep}.
   */
  protected moveStackIndex(delta: 1 | -1, allowed: boolean): void {
    if (allowed) {
      this.context.stackIndex += delta
      this.updateContext()
    }
  }

  /** Announces an undo or a redo, once the document holds its changes. */
  announceStep(changes: TIIHistoryChanges): void {
    this.updateContext()
    this.event.emitChanged(this.context)
    this.event.emitChangesCommitted({ changes })
  }

  // context.empty must reflect whether the canvas is actually empty (ClearMenuAction disables
  // Clear based on it), not just "no changes recorded at this stack index" - so this reads the
  // live model instead of the generic isChangesEmpty-based default.
  protected isStackItemEmpty(): boolean {
    return (this.#liveModel?.symbolCount ?? 0) === 0
  }

  protected isChangesEmpty(changes: TIIHistoryChanges): boolean {
    return !(
      changes.added?.length ||
      changes.updated?.length ||
      changes.erased?.length ||
      changes.replaced?.oldSymbols.length ||
      changes.variables?.length
    )
  }

  /**
   * Takes the last step back out of the history, as if it never happened: what was committed is
   * retracted, so listeners receive its reverse.
   */
  pop(): void {
    const taken = this.stack.at(-1)
    super.pop()
    if (taken && !this.isChangesEmpty(taken)) {
      this.event.emitChangesCommitted({ changes: this.reverseChanges(taken) })
    }
  }

  /**
   * Takes a symbol back out of the history, as if it had never been written, whatever steps were
   * recorded since: the stroke of a gesture the server detects a round trip later, once the user has
   * gone on writing. A step left with nothing goes with it. Listeners receive the symbol erased.
   */
  retract(symbol: TSymbol): void {
    this.logger.info("retract", { symbol })
    const standsAt = this.context.stackIndex
    this.stack = this.stack
      .map((step) => withoutSymbol(step, symbol.id))
      .filter((step, index) => {
        // The first step is where the history starts, not one that can be undone
        const isKept = index === 0 || !this.isChangesEmpty(step)
        if (!isKept && index <= standsAt) {
          this.context.stackIndex--
        }
        return isKept
      })
    this.updateContext()
    this.event.emitChangesCommitted({ changes: { erased: [symbol] } })
  }

  init(model: IIModel): void {
    this.#liveModel = model
    this.initStack({})
  }

  protected reverseChanges(changes: TIIHistoryChanges): TIIHistoryChanges {
    const reversedChanges: TIIHistoryChanges = {}
    // Every symbol list is copied, not shared: the reversed entry is a separate entry, and two
    // entries holding the same array would change together if anything ever appended to one.
    // The symbols inside stay shared — they are values, never mutated in place.
    if (changes.added) {
      reversedChanges.erased = [...changes.added]
    }
    if (changes.erased) {
      reversedChanges.added = [...changes.erased]
    }
    if (changes.updated) {
      reversedChanges.updated = changes.updated.map((pair) => ({ before: pair.after, after: pair.before }))
    }
    if (changes.replaced) {
      reversedChanges.replaced = {
        newSymbols: [...changes.replaced.oldSymbols],
        oldSymbols: [...changes.replaced.newSymbols],
      }
    }
    if (changes.variables) {
      reversedChanges.variables = changes.variables.map((v) => ({ ...v, before: v.after, after: v.before }))
    }
    return reversedChanges
  }
}
