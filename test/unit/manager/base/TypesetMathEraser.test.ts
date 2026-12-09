import { afterAll, beforeAll, describe, expect, test } from "@jest/globals"

import type { TMath } from "@/iink"
import {
  loadMathTypesetter,
  mathNodePath,
  MathUtil,
  registerBuiltinSymbolUtils,
  setMathTypesetter,
  TypesetMathEraser,
} from "@/iink"

import { buildIIMath } from "../../helpers"

describe("TypesetMathEraser", () => {
  const layer = document.createElementNS("http://www.w3.org/2000/svg", "svg")
  const eraser = new TypesetMathEraser(() => layer)

  beforeAll(async () => {
    registerBuiltinSymbolUtils()
    await loadMathTypesetter()
  })
  afterAll(() => setMathTypesetter(undefined))

  const drawn = (latex?: string): TMath => {
    const math = buildIIMath()
    math.latex = latex
    layer.appendChild(new MathUtil().getSVGElement(math))
    return math
  }

  test("finds the formula of a math drawn typeset", () => {
    expect(eraser.rootOf(drawn("x+1"))?.getAttribute("data-mml-node")).toBe("math")
  })

  test("finds no formula for a math without LaTeX, drawn as unicode text", () => {
    expect(eraser.rootOf(drawn())).toBeNull()
  })

  test("gives the LaTeX left once a part is erased", () => {
    const math = drawn("x+1")
    const one = eraser.rootOf(math)!.querySelector('[data-latex="1"]')!
    expect(eraser.latexWithout(math, [mathNodePath(one)])).toBe("x+")
  })

  test("greys only what an erase of those parts would take away", () => {
    const math = drawn("x+1")
    const root = eraser.rootOf(math)!
    const one = root.querySelector('[data-latex="1"]')!
    eraser.showErasing(math, [mathNodePath(one)])
    expect(Array.from(layer.querySelectorAll(".ms-deleting"))).toEqual([one])
  })

  test("greys the whole formula once every part is erased", () => {
    const math = drawn("1")
    const root = eraser.rootOf(math)!
    eraser.showErasing(math, [mathNodePath(root.querySelector('[data-latex="1"]')!)])
    expect(Array.from(layer.querySelectorAll(`[id="${math.id}"] .ms-deleting`))).toEqual([root])
  })

  test("finds no part where the math is not, without measuring anything", () => {
    expect(eraser.partsUnder(drawn("x+1"), [{ x: 5000, y: 5000 }], 1)).toEqual([])
  })
})
