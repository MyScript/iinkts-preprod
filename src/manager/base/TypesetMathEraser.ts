import { BoxOps, MatrixTransform, OBBOps, type TPoint } from "@/core"
import { SVGRendererConst } from "@/renderer"
import type { TMath } from "@/symbol"
import {
  mathNodeAt,
  mathNodePath,
  mathNodesErasedWith,
  mathUnitsHitBy,
  rebuildMathLatex,
  SymbolGeometry,
} from "@/symbol-utils"

/**
 * @group Manager
 * @summary What the eraser and the scratch gesture share to erase part of a typeset math
 * @remarks Works on the formula as MathJax drew it in the rendering layer: a math drawn from its
 * unicode elements, without a typesetter, has no parts and is erased whole.
 */
export class TypesetMathEraser {
  #layer: () => SVGSVGElement

  /** @param layer - The rendering layer the symbols are drawn in, read when needed */
  constructor(layer: () => SVGSVGElement) {
    this.#layer = layer
  }

  /** The math root MathJax drew a math into, if the math carries LaTeX and was drawn typeset */
  rootOf(math: TMath): Element | null {
    return math.latex ? this.#layer().querySelector(`[id="${math.id}"] [data-mml-node="math"]`) : null
  }

  /**
   * The parts of a typeset math drawn within `radius` of one of the points, by their path in the
   * formula — a redraw replaces the drawn nodes, not their place
   */
  partsUnder(math: TMath, points: TPoint[], radius: number): number[][] {
    const root = this.rootOf(math)
    const near = points.filter((p) => this.#isInBox(math, p, radius))
    if (!root || !near.length) {
      return []
    }
    return mathUnitsHitBy(root, (primitive) => near.some((p) => this.#isPrimitiveHit(primitive, p, radius))).map(
      mathNodePath
    )
  }

  /**
   * The LaTeX a typeset math is left with once those parts are erased
   * @returns Undefined once nothing is left to keep, or when the math is not drawn typeset
   */
  latexWithout(math: TMath, parts: number[][]): string | undefined {
    const root = this.rootOf(math)
    return root ? rebuildMathLatex(root, this.#nodesAt(root, parts)) : undefined
  }

  /**
   * Greys what erasing those parts would take away, and only that: the parts, a structure going
   * whole with them, or the whole formula once nothing is left of it
   */
  showErasing(math: TMath, parts: number[][]): void {
    const root = this.rootOf(math)
    if (!root) {
      return
    }
    const className = SVGRendererConst.deletingClassName
    root.parentElement?.querySelectorAll(`.${className}`).forEach((n) => n.classList.remove(className))
    mathNodesErasedWith(root, this.#nodesAt(root, parts)).forEach((n) => n.classList.add(className))
  }

  #nodesAt(root: Element, parts: number[][]): Element[] {
    return parts.map((path) => mathNodeAt(root, path)).filter((u): u is Element => !!u)
  }

  /** The math's box, widened by the radius: its outline alone is what selection reads, not its glyphs */
  #isInBox(math: TMath, point: TPoint, radius: number): boolean {
    const { x, y, width, height } = OBBOps.toBox(SymbolGeometry.boundsOf(math))
    return BoxOps.containsPoint(
      { x: x - radius, y: y - radius, width: width + 2 * radius, height: height + 2 * radius },
      point
    )
  }

  /** Whether a drawn primitive lies within `radius` of a document point, whatever the zoom, pan and matrix */
  #isPrimitiveHit(primitive: SVGGraphicsElement, point: TPoint, radius: number): boolean {
    const toScreen = this.#layer().getScreenCTM?.()
    const fromScreen = primitive.getScreenCTM?.()?.inverse()
    if (!toScreen || !fromScreen) {
      return false
    }
    const toLocal = MatrixTransform.fromDOMMatrix(fromScreen.multiply(toScreen))
    const local = MatrixTransform.applyToPoint(toLocal, point)
    const r = radius * Math.hypot(toLocal.xx, toLocal.yx)
    const { x, y, width, height } = primitive.getBBox()
    return BoxOps.containsPoint({ x: x - r, y: y - r, width: width + 2 * r, height: height + 2 * r }, local)
  }
}
