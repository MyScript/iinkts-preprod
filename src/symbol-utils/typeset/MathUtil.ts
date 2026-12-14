import type { TPartialDeep } from "@/core"
import {
  createUUID,
  estimateLabelWidth,
  isCJKChar,
  latexToUnicodeMath,
  MatrixTransform,
  mergeSymbolTransform,
  OBBOps,
  type TBox,
  type TOBB,
  type TPoint,
} from "@/core"
import { mergeSymbolStyle, type TStyle } from "@/style"
import { computeChildrenOverlaps, SymbolType, type TMath, type TMathElement } from "@/symbol"

import { DecoratorUtil } from "../decorator/DecoratorUtil"
import { SVGBuilder } from "../SVGBuilder"
import { getMathTypesetter, loadMathTypesetter, type TMathTypeset } from "./MathTypesetter"
import { TypesetUtil } from "./TypesetUtil"

// The font the conversion gives the CJK chars of a math block: the one of the text blocks
const CJK_FONT_FAMILY = "inherit"

/**
 * @group SymbolUtils
 */
export class MathUtil extends TypesetUtil<TMath> {
  /** Font size of an operator's limits, as a share of the operator's own size */
  static readonly LIMIT_FONT_RATIO = 0.35
  /** Baseline of an upper limit above the main baseline, in limit font sizes */
  static readonly LIMIT_ABOVE = 2.3
  /** Baseline of a lower limit below the main baseline, in limit font sizes */
  static readonly LIMIT_BELOW = 1.9
  /** How far a large operator carrying limits is lowered below the main baseline, in its font size */
  static readonly OPERATOR_DROP = 0.15
  /** Class of the svg a typeset math is drawn in: the stylesheet outlines its glyphs when selected */
  static readonly TYPESET_CLASS_NAME = "ms-math-typeset"

  readonly type = SymbolType.Math

  create(partial: TPartialDeep<TMath>): TMath {
    return MathUtil.createFromPartial(partial)
  }

  /**
   * The typeset LaTeX when there is a typesetter and it can lay the LaTeX out, otherwise the unicode
   * elements: one text element per element when any of them is a super- or subscript, laid out by
   * hand; otherwise one text element with a tspan each, the way text does it.
   *
   * The hand-laid branch exists because a tspan cannot be lifted off the baseline on its own here —
   * the positions are computed from each element's own font size.
   */
  protected buildContent(math: TMath): SVGElement[] {
    const typesetter = getMathTypesetter()
    if (math.latex && !typesetter) {
      // Drawn as unicode for now: whoever listens to onMathTypesetterLoaded draws it again
      void loadMathTypesetter()
    }
    const typeset = math.latex ? typesetter?.(math.latex) : undefined
    if (typeset) {
      return [this.placeTypeset(math, typeset)]
    }
    const attributesOf = (element: TMathElement): Record<string, string> => ({
      id: element.id,
      fill: element.color,
      "font-size": `${element.fontSize}px`,
      "font-weight": element.fontWeight.toString(),
      "font-family": element.fontFamily,
    })

    const hasScript = math.elements.some((e) => e.position === "superscript" || e.position === "subscript")
    if (!hasScript) {
      const mathElement = SVGBuilder.createText(math.point, "")
      math.elements.forEach((e) => mathElement.appendChild(SVGBuilder.createTSpan(e.label, attributesOf(e))))
      return [mathElement]
    }

    let currentX = math.point.x
    const baselineY = math.point.y
    const isScript = (element?: TMathElement): boolean =>
      element?.position === "superscript" || element?.position === "subscript"
    return math.elements.map((e, index) => {
      let x = currentX
      let y = baselineY

      const width = estimateLabelWidth(e.label, e.fontSize)
      if (e.position === "superscript") {
        y = baselineY - e.fontSize * MathUtil.LIMIT_ABOVE
        x = currentX - width / 2
      } else if (e.position === "subscript") {
        y = baselineY + e.fontSize * MathUtil.LIMIT_BELOW
        x = currentX - width / 2
      } else if (isScript(math.elements[index + 1])) {
        // The large operator carrying the limits: its glyph sits too high on the text baseline
        y = baselineY + e.fontSize * MathUtil.OPERATOR_DROP
      }

      const textElement = SVGBuilder.createText({ x, y }, e.label)
      Object.entries(attributesOf(e)).forEach(([key, value]) => textElement.setAttribute(key, value))

      if (e.position === "normal") {
        currentX = x + width
      }
      return textElement
    })
  }

  /** The typeset svg sized at the first element's font size, its baseline on `math.point` */
  protected placeTypeset(math: TMath, { svg, width, height, depth }: TMathTypeset): SVGSVGElement {
    const [first] = math.elements
    const fontSize = first?.fontSize ?? 16
    svg.classList.add(MathUtil.TYPESET_CLASS_NAME)
    svg.setAttribute("x", `${math.point.x}`)
    svg.setAttribute("y", `${math.point.y - (height - depth) * fontSize}`)
    svg.setAttribute("width", `${width * fontSize}`)
    svg.setAttribute("height", `${height * fontSize}`)
    // MathJax paints in currentColor
    svg.setAttribute("color", first?.color ?? math.style.color ?? "black")
    this.inheritCJKFont(svg)
    return svg
  }

  /** MathJax has no glyph for CJK chars and draws them as text in its serif: they take the text font instead */
  protected inheritCJKFont(svg: SVGSVGElement): void {
    svg.querySelectorAll("text").forEach((text) => {
      if ([...(text.textContent ?? "")].some(isCJKChar)) {
        text.setAttribute("font-family", CJK_FONT_FAMILY)
      }
    })
  }

  static createMath(elements: TMathElement[], point: TPoint, boundsBox: TBox, style?: TPartialDeep<TStyle>): TMath {
    const mergedStyle = mergeSymbolStyle(style)
    const now = Date.now()
    return {
      type: SymbolType.Math,
      id: `${SymbolType.Math}-${createUUID()}`,
      style: mergedStyle,
      creationTime: now,
      modificationDate: now,
      point,
      elements,
      decorators: [],
      bounds: OBBOps.fromBox(boundsBox),
      transform: MatrixTransform.identity(),
    }
  }

  static createFromPartial(partial: TPartialDeep<TMath>): TMath {
    if (!partial.elements?.length) {
      throw new Error(`TMath requires elements`)
    }
    if (!partial.point) {
      throw new Error(`TMath requires point`)
    }
    if (!partial.bounds) {
      throw new Error(`TMath requires bounds`)
    }

    const elements: TMathElement[] = partial.elements.map((e) => ({
      id: e!.id!,
      label: e!.label!,
      fontSize: e!.fontSize!,
      fontWeight: e!.fontWeight! as "normal" | "bold",
      fontFamily: e!.fontFamily!,
      color: e!.color!,
      bounds: {
        x: e!.bounds!.x!,
        y: e!.bounds!.y!,
        width: e!.bounds!.width!,
        height: e!.bounds!.height!,
      },
    }))

    const rawBounds = partial.bounds as unknown
    const boundsBox: TBox =
      rawBounds && typeof rawBounds === "object" && "center" in rawBounds
        ? OBBOps.toBox(rawBounds as TOBB)
        : (rawBounds as TBox)
    const math = MathUtil.createMath(elements, partial.point as TPoint, boundsBox, partial.style)

    if (partial.id) {
      math.id = partial.id
    }
    if (partial.latex) {
      math.latex = partial.latex
    }
    math.transform = mergeSymbolTransform(partial.transform)
    if (partial.decorators) {
      math.decorators = partial.decorators
        .filter((d) => d?.kind && d?.style)
        .map((d) => DecoratorUtil.createDecorator(d!.kind!, d!.style!))
    }
    return math
  }

  /**
   * Replace the LaTeX of a math, and its unicode elements with the one element drawn without a
   * typesetter, styled as the first element was. Its bounds are left to be measured again.
   */
  static setLatex(math: TMath, latex: string): void {
    const [first] = math.elements
    math.latex = latex
    math.elements = [
      { ...first, id: `math-element-${createUUID()}`, label: latexToUnicodeMath(latex), position: "normal" },
    ]
    math.modificationDate = Date.now()
  }

  static getChildrenOverlaps(math: TMath, points: TPoint[]): TMathElement[] {
    return computeChildrenOverlaps(math.elements, points)
  }

  static updateChildrenStyle(math: TMath): void {
    math.elements.forEach((e) => {
      if (math.style.color) {
        e.color = math.style.color
      }
    })
    math.modificationDate = Date.now()
  }

  static updateChildrenFont(
    math: TMath,
    {
      fontSize,
      fontWeight,
      fontFamily,
    }: {
      fontSize?: number
      fontWeight?: "normal" | "bold"
      fontFamily?: string
    }
  ): void {
    math.elements.forEach((e) => {
      if (fontSize) {
        e.fontSize = fontSize
      }
      if (fontWeight) {
        e.fontWeight = fontWeight
      }
      if (fontFamily) {
        e.fontFamily = fontFamily
      }
    })
    math.modificationDate = Date.now()
  }

  /** Whether every element of the math block is bold. An empty block is not. */
  static isBold(math: TMath): boolean {
    return math.elements.length > 0 && math.elements.every((e) => e.fontWeight === "bold")
  }

  static getLabel(math: TMath): string {
    return math.elements.map((e) => e.label).join("")
  }

  static toJSON(math: TMath): TPartialDeep<TMath> {
    return {
      id: math.id,
      type: math.type,
      point: math.point,
      elements: math.elements,
      latex: math.latex,
      decorators: math.decorators,
      bounds: OBBOps.toBox(math.bounds),
      style: math.style,
    }
  }
}
