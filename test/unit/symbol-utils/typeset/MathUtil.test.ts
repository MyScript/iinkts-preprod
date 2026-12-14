import { afterEach, beforeEach, describe, expect, test } from "@jest/globals"

import {
  computeClosedEdges,
  computeTypesetSnapPoints,
  computeTypesetVertices,
  getMathTypesetter,
  MathUtil,
  MatrixTransform,
  OBBOps,
  onMathTypesetterLoaded,
  registerBuiltinSymbolUtils,
  setMathTypesetter,
  SymbolType,
  type TMathElement,
} from "@/iink"

import { buildIIMath } from "../../helpers"

const makeMathElement = (label: string, bounds = { x: 0, y: 0, width: 50, height: 30 }): TMathElement => ({
  id: "e1",
  label,
  fontSize: 14,
  fontWeight: "normal",
  fontFamily: "Arial",
  color: "#000000",
  bounds,
})

// `overlaps` reads through `SymbolGeometry`, which resolves the util from the registry — that is
// what buys it the per-symbol geometry cache.
registerBuiltinSymbolUtils()

describe("MathUtil", () => {
  let util: MathUtil

  beforeEach(() => {
    util = new MathUtil()
  })

  test("should have type math", () => {
    expect(util.type).toBe(SymbolType.Math)
  })

  describe("create", () => {
    test("should create a math from partial", () => {
      const point = { x: 5, y: 10 }
      const boundsBox = { x: 5, y: 10, width: 80, height: 40 }
      const elements = [makeMathElement("x=1", boundsBox)]
      const math = util.create({ elements, point, bounds: OBBOps.fromBox(boundsBox) })
      expect(math.type).toBe(SymbolType.Math)
      expect(math.point).toEqual(point)
    })

    test("should generate a unique id each call", () => {
      const boundsBox2 = { x: 0, y: 0, width: 50, height: 30 }
      const elements = [makeMathElement("x=1", boundsBox2)]
      const m1 = util.create({ elements, point: { x: 0, y: 0 }, bounds: OBBOps.fromBox(boundsBox2) })
      const m2 = util.create({ elements, point: { x: 0, y: 0 }, bounds: OBBOps.fromBox(boundsBox2) })
      expect(m1.id).not.toBe(m2.id)
    })

    test("setLatex writes the LaTeX and its unicode fallback, styled as the first element was", () => {
      const boundsBox = { x: 0, y: 0, width: 50, height: 30 }
      const math = util.create({
        elements: [{ ...makeMathElement("x²", boundsBox), color: "#ff0000", fontSize: 21 }],
        point: { x: 0, y: 30 },
        bounds: OBBOps.fromBox(boundsBox),
        latex: "x^{2}",
      })
      MathUtil.setLatex(math, "\\frac{1}{2}")
      expect(math.latex).toBe("\\frac{1}{2}")
      expect(math.elements.map((e) => [e.label, e.color, e.fontSize, e.position])).toEqual([
        ["1/2", "#ff0000", 21, "normal"],
      ])
    })

    test("keeps the LaTeX through toJSON and back, so a saved session typesets again", () => {
      const boundsBox = { x: 0, y: 0, width: 50, height: 30 }
      const math = util.create({
        elements: [makeMathElement("x²", boundsBox)],
        point: { x: 0, y: 30 },
        bounds: OBBOps.fromBox(boundsBox),
        latex: "x^{2}",
      })
      expect(math.latex).toBe("x^{2}")
      expect(util.create(MathUtil.toJSON(math)).latex).toBe("x^{2}")
    })
  })

  describe("getGeometry", () => {
    test("matches the legacy MathOps geometry already computed by create, not merely itself", () => {
      const math = buildIIMath()

      const geometry = util.getGeometry(math)

      expect(geometry.bounds).toEqual(math.bounds)
      expect(geometry.vertices).toEqual(computeTypesetVertices(OBBOps.toUnrotatedBox(math.bounds)))
      // Oracle is the shared typeset helper, not the stored field it replaced.
      expect(util.getSnapPoints(math)).toEqual(computeTypesetSnapPoints(OBBOps.toUnrotatedBox(math.bounds), math.point))
      expect(geometry.edges).toEqual(computeClosedEdges(geometry.vertices))
      // A closed shape's length is its perimeter. The record it replaced reported 0 for a typeset
      // symbol, which was a placeholder rather than a measurement — nothing read it.
      expect(geometry.length).toBe(
        geometry.edges.reduce((sum, e) => sum + Math.hypot(e.p2.x - e.p1.x, e.p2.y - e.p1.y), 0)
      )
    })
  })

  describe("overlaps", () => {
    test("should return true when math overlaps given box", () => {
      const math = buildIIMath("y=x", { boundingBox: { x: 5, y: 5, width: 20, height: 10 } })
      expect(util.overlaps(math, { x: 0, y: 0, width: 30, height: 30 })).toBe(true)
    })

    test("should return false when math is outside given box", () => {
      const math = buildIIMath("y=x", { boundingBox: { x: 100, y: 100, width: 20, height: 10 } })
      expect(util.overlaps(math, { x: 0, y: 0, width: 5, height: 5 })).toBe(false)
    })
  })

  describe("getSVGElement", () => {
    test("emits no transform attribute for a symbol that was never moved", () => {
      const math = buildIIMath()
      expect(util.getSVGElement(math).getAttribute("transform")).toBeNull()
    })

    test("advances past a chinese element by 1 em per char when scripts are laid out by hand", () => {
      const element = (label: string, position: TMathElement["position"]): TMathElement => ({
        ...makeMathElement(label),
        id: label,
        fontSize: 10,
        position,
      })
      const elements = [element("面积", "normal"), element("2", "superscript"), element("=1", "normal")]
      const math = util.create({
        elements,
        point: { x: 0, y: 0 },
        bounds: OBBOps.fromBox({ x: 0, y: 0, width: 50, height: 30 }),
      })
      // createFromPartial drops `position`, put the elements back as the conversion builds them
      math.elements = elements

      const texts = Array.from(util.getSVGElement(math).querySelectorAll("text"))

      expect(texts.map((t) => Number(t.getAttribute("x")))).toEqual([0, 20 - 3, 20])
    })

    test("emits the symbol's matrix as the element transform once moved", () => {
      const math = buildIIMath()
      math.transform = MatrixTransform.identity().translate(3, 4)
      expect(util.getSVGElement(math).getAttribute("transform")).toBe("matrix(1, 0, 0, 1, 3, 4)")
    })

    describe("with a typesetter", () => {
      const typesetSvg = () => document.createElementNS("http://www.w3.org/2000/svg", "svg")
      afterEach(() => setMathTypesetter(undefined))

      test("draws the typeset LaTeX at the element font size, its baseline on the math point", () => {
        setMathTypesetter(() => ({ svg: typesetSvg(), width: 3, height: 2, depth: 0.5 }))
        const math = buildIIMath()
        math.latex = "x^{2}"
        math.point = { x: 10, y: 100 }
        math.elements.forEach((e) => {
          e.fontSize = 20
          e.color = "#ff0000"
        })
        const svg = util.getSVGElement(math).querySelector("svg")!
        expect(["x", "y", "width", "height", "color"].map((a) => svg.getAttribute(a))).toEqual([
          "10",
          "70",
          "60",
          "40",
          "#ff0000",
        ])
      })

      test("marks the typeset svg so the stylesheet outlines its glyphs when selected", () => {
        setMathTypesetter(() => ({ svg: typesetSvg(), width: 3, height: 2, depth: 0.5 }))
        const math = buildIIMath()
        math.latex = "x^{2}"
        const svg = util.getSVGElement(math).querySelector("svg")!
        expect(svg.classList.contains(MathUtil.TYPESET_CLASS_NAME)).toBe(true)
      })

      test("draws the Chinese characters MathJax has no glyph for with the font of the text blocks", () => {
        const typesetText = (label: string) => {
          const text = document.createElementNS("http://www.w3.org/2000/svg", "text")
          text.setAttribute("font-family", "serif")
          text.textContent = label
          return text
        }
        setMathTypesetter(() => {
          const svg = typesetSvg()
          svg.append(typesetText("米"), typesetText("x"))
          return { svg, width: 3, height: 2, depth: 0.5 }
        })
        const math = buildIIMath()
        math.latex = "3米"
        const texts = [...util.getSVGElement(math).querySelectorAll("svg text")]
        expect(texts.map((t) => t.getAttribute("font-family"))).toEqual(["inherit", "serif"])
      })

      test("falls back to the unicode elements when the LaTeX cannot be typeset", () => {
        setMathTypesetter(() => undefined)
        const math = buildIIMath()
        math.latex = "\\frac{1}{"
        const group = util.getSVGElement(math)
        expect(group.querySelector("svg")).toBeNull()
        expect(group.querySelector("text")).not.toBeNull()
      })

      test("starts loading the typesetter when it draws LaTeX before one is there", async () => {
        setMathTypesetter(undefined)
        let unsubscribe = () => {}
        const loaded = new Promise<void>((resolve) => (unsubscribe = onMathTypesetterLoaded(resolve)))
        const math = buildIIMath()
        math.latex = "x^{2}"
        expect(util.getSVGElement(math).querySelector("svg")).toBeNull()
        await loaded
        unsubscribe()
        expect(getMathTypesetter()).toBeDefined()
      })

      test("falls back to the unicode elements for a math without LaTeX", () => {
        setMathTypesetter(() => ({ svg: typesetSvg(), width: 3, height: 2, depth: 0.5 }))
        expect(util.getSVGElement(buildIIMath()).querySelector("svg")).toBeNull()
      })
    })

    test("lowers a large operator below the baseline and keeps its limits clear of it", () => {
      const element = (label: string, fontSize: number, position: TMathElement["position"]): TMathElement => ({
        ...makeMathElement(label),
        fontSize,
        position,
      })
      const math = MathUtil.createMath(
        [
          element("∫", 100, "normal"),
          element("3", 35, "superscript"),
          element("0", 35, "subscript"),
          element("x", 100, "normal"),
        ],
        { x: 0, y: 200 },
        { x: 0, y: 0, width: 100, height: 200 }
      )
      const ys = Array.from(util.getSVGElement(math).querySelectorAll("text")).map((t) => Number(t.getAttribute("y")))
      expect(ys).toEqual([215, 200 - 35 * 2.3, 200 + 35 * 1.9, 200])
    })
  })

  describe("getSnapPoints", () => {
    test("should return the math's snap points, computed from its measured box", () => {
      const math = buildIIMath()
      const result = util.getSnapPoints(math)
      expect(result).toStrictEqual(computeTypesetSnapPoints(OBBOps.toUnrotatedBox(math.bounds), math.point))
    })
  })

  describe("capability flags (defaults)", () => {
    test("canSelect should return true", () => {
      expect(util.canSelect(buildIIMath())).toBe(true)
    })

    test("canTransform should return true", () => {
      expect(util.canTransform(buildIIMath())).toBe(true)
    })

    test("canResize should return true", () => {
      expect(util.canResize(buildIIMath())).toBe(true)
    })

    test("canRotate should return true", () => {
      expect(util.canRotate(buildIIMath())).toBe(true)
    })
  })
})
