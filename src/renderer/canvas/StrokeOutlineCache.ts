import type { TPointer } from "@/core"
import { computeOutlinePointers, readNibOverrides } from "@/style"
import type { TStroke } from "@/symbol"

import type { TComposablePath } from "./strokeOutline"
import { traceStrokeHead, traceStrokeQuadratic, traceStrokeTail } from "./strokeOutline"

/**
 * The outline of the stroke being written, traced again only where it changed.
 *
 * Rebuilding the whole outline on every frame made drawing cost grow with the stroke: 2.7 ms per
 * frame at 600 points, almost all of it in the outline geometry, while the widths it starts from
 * cost next to nothing. So the widths are still recomputed for the whole stroke each time — they
 * depend on its total length and speed, and recomputing them keeps the outline exactly the one the
 * SVG will draw — but each curve is kept as long as the three pointers it is traced from are
 * unchanged. Only the end, where the taper follows the pen, is traced again.
 *
 * The curves that did not change on a call settle into a prefix, so the prefix only grows, except
 * when an earlier curve changes after all (a short stroke whose start taper still lengthens), which
 * rebuilds it from the kept curves without tracing them again. {@link path} composes that prefix, the
 * curves that changed and the closing cap into one path: filled separately, their anti-aliased edges
 * left faint seams where they meet.
 * @group Renderer
 */
export class StrokeOutlineCache<P extends TComposablePath<P> = Path2D> {
  #createPath: () => P
  #strokeId?: string
  #width = 0
  /** The outline pointers of the previous call, which every piece of the outline is checked against. */
  #previous: TPointer[] = []
  #segments: P[] = []
  #prefix?: P
  #prefixEnd = 0

  constructor(createPath: () => P) {
    this.#createPath = createPath
  }

  /** Forgets the stroke, so the next call traces from scratch. */
  reset(): void {
    this.#strokeId = undefined
    this.#previous = []
    this.#segments = []
    this.#prefix = undefined
    this.#prefixEnd = 0
  }

  /** The path to fill for the outline of `stroke` as it is now; nothing for a stroke without points. */
  path(stroke: TStroke): P | undefined {
    const pointers = computeOutlinePointers(
      stroke.pointers,
      stroke.pointerType,
      stroke.style.pen,
      readNibOverrides(stroke.style)
    )
    if (!pointers.length) {
      return undefined
    }
    this.#follow(stroke)
    const moved = this.#movedPointers(pointers)
    const firstChanged = this.#updateSegments(pointers, moved)
    this.#updatePrefix(pointers, moved, firstChanged)
    this.#previous = pointers
    return this.#compose(pointers)
  }

  /** Starts over for another stroke, or for the same one drawn at another width. */
  #follow(stroke: TStroke): void {
    if (stroke.id !== this.#strokeId || stroke.style.width !== this.#width) {
      this.reset()
      this.#strokeId = stroke.id
      this.#width = stroke.style.width
    }
  }

  /**
   * Which pointers differ from the previous call — in position or in drawn width, the only inputs of
   * the outline. Compared in place rather than through per-curve keys: allocating and comparing one
   * key per curve on every frame was the largest cost left once the tracing itself was cached.
   */
  #movedPointers(pointers: TPointer[]): boolean[] {
    const previous = this.#previous
    return pointers.map((pointer, i) => {
      const before = previous[i]
      return !before || before.x !== pointer.x || before.y !== pointer.y || before.p !== pointer.p
    })
  }

  /** Re-traces every curve whose pointers changed; returns the index of the first one that did. */
  #updateSegments(pointers: TPointer[], moved: boolean[]): number {
    const count = Math.max(0, pointers.length - 2)
    let firstChanged = count
    this.#segments.length = Math.min(this.#segments.length, count)
    for (let i = 0; i < count; i++) {
      if (!this.#segments[i] || moved[i] || moved[i + 1] || moved[i + 2]) {
        const path = this.#createPath()
        traceStrokeQuadratic(path, pointers, i, this.#width)
        this.#segments[i] = path
        firstChanged = Math.min(firstChanged, i)
      }
    }
    return firstChanged
  }

  /**
   * Grows the prefix up to `firstChanged`, or rebuilds it when the head or a curve already in it
   * changed. A call that changed nothing leaves it where it was: swallowing the end then would only
   * force a rebuild on the next point, whose taper moves those curves again.
   */
  #updatePrefix(pointers: TPointer[], moved: boolean[], firstChanged: number): void {
    const count = this.#segments.length
    const end = firstChanged < count ? firstChanged : Math.min(this.#prefixEnd, count)
    // The head is the dot and the half segment to the first curve, or the dot alone below three points
    const headMoved = moved[0] || moved[1] || pointers.length < 3 !== this.#previous.length < 3
    if (!this.#prefix || headMoved || end < this.#prefixEnd) {
      this.#prefix = this.#createPath()
      traceStrokeHead(this.#prefix, pointers, this.#width)
      this.#prefixEnd = 0
    }
    for (; this.#prefixEnd < end; this.#prefixEnd++) {
      this.#prefix.addPath(this.#segments[this.#prefixEnd])
    }
  }

  /** The prefix, the curves still changing and the closing cap, as one path. */
  #compose(pointers: TPointer[]): P {
    const path = this.#createPath()
    path.addPath(this.#prefix!)
    for (let i = this.#prefixEnd; i < this.#segments.length; i++) {
      path.addPath(this.#segments[i])
    }
    traceStrokeTail(path, pointers, this.#width)
    return path
  }
}
