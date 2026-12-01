import type { TBox, TPoint } from "@/core"
import { DefaultStyle } from "@/style"
import type { TEdge, TStroke, TSymbol } from "@/symbol"
import { EdgeDecoration, isStroke } from "@/symbol"
import { EdgeUtil, symbolRegistry } from "@/symbol-utils"

import { StrokeOutlineCache } from "./StrokeOutlineCache"

/**
 * The arrow head marker of the SVG renderer (`createDefs`): a 5 × 5 triangle in stroke widths, its
 * reference point 4 widths along it — so the tip overshoots the line's end by one width. Points are
 * relative to that reference, x along the line.
 */
const ARROW_HEAD: readonly TPoint[] = [
  { x: -4, y: -2.5 },
  { x: 1, y: 0 },
  { x: -4, y: 2.5 },
]

/**
 * The surface the symbol being drawn is painted on, above the SVG layer, until the pointer lifts and
 * the finished symbol joins the SVG.
 *
 * A canvas rather than an SVG overlay for two reasons. A canvas can be asked for a `desynchronized`
 * context, which lets the browser show what is drawn without waiting for the next composited frame
 * — the largest share of pen latency where it is honoured (Chrome on ChromeOS, Windows, Android);
 * elsewhere the flag is ignored. And a stroke is traced into it incrementally
 * ({@link StrokeOutlineCache}), where the SVG overlay rebuilt the whole outline and had the browser
 * parse it again on every frame.
 *
 * It keeps the CAPTURE layer's attributes, so a stylesheet that targeted `[data-layer="CAPTURE"]`
 * still applies.
 * @group Renderer
 */
export class CurrentSymbolCanvas {
  readonly element: HTMLCanvasElement
  #context: CanvasRenderingContext2D | null
  #outline = new StrokeOutlineCache<Path2D>(() => new Path2D())
  #width = 0
  #height = 0
  #viewBox: TBox = { x: 0, y: 0, width: 0, height: 0 }

  constructor() {
    this.element = document.createElement("canvas")
    this.element.setAttribute("data-layer", "CAPTURE")
    this.element.style.pointerEvents = "none"
    this.#context = this.element.getContext("2d", { desynchronized: true })
  }

  /**
   * Follows the SVG layer: its size on screen and its viewBox. The bitmap is only reallocated when
   * the size changes, not on every pan.
   */
  resize(width: number, height: number, viewBox: TBox): void {
    this.#viewBox = { ...viewBox }
    if (width === this.#width && height === this.#height) {
      return
    }
    this.#width = width
    this.#height = height
    const ratio = window.devicePixelRatio || 1
    this.element.width = Math.round(width * ratio)
    this.element.height = Math.round(height * ratio)
    this.element.style.width = `${width}px`
    this.element.style.height = `${height}px`
  }

  /** Replaces what is shown with `symbol`. */
  draw(symbol: TSymbol): void {
    const context = this.#context
    if (!context) {
      return
    }
    this.#clearPixels(context)
    const view = this.#view()
    const ratio = window.devicePixelRatio || 1
    context.save()
    context.setTransform(ratio * view.scale, 0, 0, ratio * view.scale, ratio * view.x, ratio * view.y)
    if (isStroke(symbol)) {
      this.#paintStroke(context, symbol)
    } else {
      this.#paintPath(context, symbol, view.scale)
    }
    context.restore()
  }

  /** Empties the surface and forgets the stroke, once the symbol has joined the SVG. */
  clear(): void {
    this.#outline.reset()
    if (this.#context) {
      this.#clearPixels(this.#context)
    }
  }

  remove(): void {
    this.element.remove()
  }

  #clearPixels(context: CanvasRenderingContext2D): void {
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, this.element.width, this.element.height)
  }

  /** Where the viewBox lands on the canvas, as `preserveAspectRatio="xMidYMid meet"` places it on the SVG. */
  #view(): { scale: number; x: number; y: number } {
    const { x, y, width, height } = this.#viewBox
    if (!width || !height) {
      return { scale: 1, x: -x, y: -y }
    }
    const scale = Math.min(this.#width / width, this.#height / height)
    return {
      scale,
      x: (this.#width - width * scale) / 2 - x * scale,
      y: (this.#height - height * scale) / 2 - y * scale,
    }
  }

  /**
   * An opaque fill, the opacity on the element: the outline is many subpaths that overlap where they
   * meet, and a translucent fill would darken every overlap.
   */
  #paintStroke(context: CanvasRenderingContext2D, stroke: TStroke): void {
    const { xx, yx, xy, yy, tx, ty } = stroke.transform
    context.transform(xx, yx, xy, yy, tx, ty)
    context.fillStyle = stroke.style.color || DefaultStyle.color!
    this.element.style.opacity = String(stroke.style.opacity ?? 1)
    const path = this.#outline.path(stroke)
    if (path) {
      context.fill(path)
    }
  }

  /**
   * A shape or an edge, painted from the very element its util builds for the SVG layer — its `d`,
   * colours, width and transform — so the two cannot drift apart. These have a handful of points:
   * rebuilding them each frame costs nothing worth caching.
   */
  #paintPath(context: CanvasRenderingContext2D, symbol: TSymbol, scale: number): void {
    const element = symbolRegistry.getUtilFor(symbol).getSVGElement(symbol)
    const d = element?.getAttribute("d")
    if (!element || !d) {
      return
    }
    const matrix = element.transform?.baseVal?.consolidate()?.matrix
    if (matrix) {
      context.transform(matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f)
    }
    this.element.style.opacity = element.getAttribute("opacity") ?? "1"
    const path = new Path2D(d)
    const fill = element.getAttribute("fill")
    if (CurrentSymbolCanvas.#paints(fill)) {
      context.fillStyle = fill
      context.fill(path)
    }
    const stroke = element.getAttribute("stroke")
    if (CurrentSymbolCanvas.#paints(stroke)) {
      const width = Number(element.getAttribute("stroke-width")) || DefaultStyle.width
      this.#strokePath(context, path, stroke, width / scale)
      this.#paintArrowHeads(context, symbol, stroke, width)
    }
  }

  /** `vector-effect: non-scaling-stroke` on the SVG path: the width stays the same at any zoom. */
  #strokePath(context: CanvasRenderingContext2D, path: Path2D, color: string, width: number): void {
    context.strokeStyle = color
    context.lineWidth = width
    context.lineCap = "round"
    context.lineJoin = "round"
    context.stroke(path)
  }

  /** The SVG draws these as markers, which a `Path2D` cannot carry. Only a line is drawn by hand. */
  #paintArrowHeads(context: CanvasRenderingContext2D, symbol: TSymbol, color: string, width: number): void {
    if (!EdgeUtil.isEdge(symbol) || !EdgeUtil.isLineEdge(symbol)) {
      return
    }
    const edge: TEdge = symbol
    context.fillStyle = color
    if (symbol.endDecoration === EdgeDecoration.Arrow) {
      this.#paintArrowHead(context, symbol.end, symbol.start, width)
    }
    if (edge.startDecoration === EdgeDecoration.Arrow) {
      // `auto-start-reverse`: the start marker points away from the line, back past its start
      this.#paintArrowHead(context, symbol.start, symbol.end, width)
    }
  }

  #paintArrowHead(context: CanvasRenderingContext2D, tip: TPoint, from: TPoint, width: number): void {
    const angle = Math.atan2(tip.y - from.y, tip.x - from.x)
    const cos = Math.cos(angle) * width
    const sin = Math.sin(angle) * width
    const head = new Path2D()
    ARROW_HEAD.forEach(({ x, y }, i) => {
      const px = tip.x + x * cos - y * sin
      const py = tip.y + x * sin + y * cos
      if (i === 0) {
        head.moveTo(px, py)
      } else {
        head.lineTo(px, py)
      }
    })
    head.closePath()
    context.fill(head)
  }

  static #paints(color: string | null): color is string {
    return !!color && color !== "transparent" && color !== "none"
  }
}
