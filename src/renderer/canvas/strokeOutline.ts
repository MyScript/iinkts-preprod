import type { TPointer } from "@/core"
import {
  computeFinalOutlinePoints,
  computeLineOutlinePoints,
  computeMiddlePointer,
  computeQuadraticOutlinePoints,
  TWO_PI,
} from "@/core"

/**
 * What a stroke outline is traced into: a canvas context or a `Path2D`, which share these four
 * commands.
 * @group Renderer
 */
export type TOutlinePath = Pick<CanvasPath, "moveTo" | "lineTo" | "quadraticCurveTo" | "arc">

/**
 * A traced path that can absorb another one, as `Path2D.addPath` does.
 * @group Renderer
 */
export type TComposablePath<P> = TOutlinePath & { addPath(path: P): void }

/**
 * The round dot a stroke starts with. Counter-clockwise, like the `a` arcs of `StrokeUtil.getSVGPath`:
 * the winding has to match the segments it overlaps, or the fill cancels where they meet.
 * @group Renderer
 */
export function traceArc(path: TOutlinePath, center: TPointer, radius: number): void {
  path.arc(center.x, center.y, radius, 0, TWO_PI, true)
}

/** @group Renderer */
export function traceLine(path: TOutlinePath, begin: TPointer, end: TPointer, width: number): void {
  const { linkPoints1, linkPoints2 } = computeLineOutlinePoints(begin, end, width)
  path.moveTo(linkPoints1[0].x, linkPoints1[0].y)
  path.lineTo(linkPoints2[0].x, linkPoints2[0].y)
  path.lineTo(linkPoints2[1].x, linkPoints2[1].y)
  path.lineTo(linkPoints1[1].x, linkPoints1[1].y)
}

/** @group Renderer */
export function traceQuadratic(
  path: TOutlinePath,
  begin: TPointer,
  end: TPointer,
  ctrl: TPointer,
  width: number
): void {
  const { linkPoints1, linkPoints2, linkPoints3 } = computeQuadraticOutlinePoints(begin, end, ctrl, width)
  path.moveTo(linkPoints1[0].x, linkPoints1[0].y)
  path.quadraticCurveTo(linkPoints3[0].x, linkPoints3[0].y, linkPoints2[0].x, linkPoints2[0].y)
  path.lineTo(linkPoints2[1].x, linkPoints2[1].y)
  path.quadraticCurveTo(linkPoints3[1].x, linkPoints3[1].y, linkPoints1[1].x, linkPoints1[1].y)
}

/** @group Renderer */
export function traceFinal(path: TOutlinePath, begin: TPointer, end: TPointer, width: number): void {
  const points = computeFinalOutlinePoints(begin, end, width)
  path.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) {
    path.lineTo(points[i].x, points[i].y)
  }
}

/**
 * The start of a stroke: its dot, and the half segment up to the first curve. A stroke of fewer than
 * three points is that dot alone.
 *
 * `pointers` are outline pointers — `p` already replaced by the width to draw, see
 * `computeOutlinePointers`.
 * @group Renderer
 */
export function traceStrokeHead(path: TOutlinePath, pointers: readonly TPointer[], width: number): void {
  const first = pointers[0]
  if (pointers.length < 3) {
    traceArc(path, first, width * 0.6)
    return
  }
  traceArc(path, first, width * first.p)
  traceLine(path, first, computeMiddlePointer(first, pointers[1]), width)
}

/**
 * The curve through `pointers[index + 1]`, between the middles of its two neighbouring segments. It
 * depends on those three pointers and nothing else, which is what lets it be traced once and kept.
 * @group Renderer
 */
export function traceStrokeQuadratic(
  path: TOutlinePath,
  pointers: readonly TPointer[],
  index: number,
  width: number
): void {
  const begin = computeMiddlePointer(pointers[index], pointers[index + 1])
  const end = computeMiddlePointer(pointers[index + 1], pointers[index + 2])
  traceQuadratic(path, begin, end, pointers[index + 1], width)
}

/**
 * The last half segment and the round cap closing it. Nothing for a stroke of fewer than three points.
 * @group Renderer
 */
export function traceStrokeTail(path: TOutlinePath, pointers: readonly TPointer[], width: number): void {
  const count = pointers.length
  if (count < 3) {
    return
  }
  const beforeLast = pointers[count - 2]
  const last = pointers[count - 1]
  traceLine(path, computeMiddlePointer(beforeLast, last), last, width)
  traceFinal(path, beforeLast, last, width)
}

/**
 * The whole outline of a stroke, in one pass: the same subpaths `StrokeUtil.getSVGPath` writes as
 * `d`, as canvas commands.
 * @group Renderer
 */
export function traceStrokeOutline(path: TOutlinePath, pointers: readonly TPointer[], width: number): void {
  if (!pointers.length) {
    return
  }
  traceStrokeHead(path, pointers, width)
  for (let i = 0; i < pointers.length - 2; i++) {
    traceStrokeQuadratic(path, pointers, i, width)
  }
  traceStrokeTail(path, pointers, width)
}
