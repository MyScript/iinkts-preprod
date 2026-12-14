import { afterEach, describe, expect, test } from "@jest/globals"

import {
  getMathTypesetter,
  loadMathTypesetter,
  onMathTypesetterLoaded,
  setMathTypesetter,
  type TMathTypeset,
} from "@/iink"

describe("MathTypesetter", () => {
  afterEach(() => setMathTypesetter(undefined))

  test("has no typesetter until one is loaded or set", () => {
    expect(getMathTypesetter()).toBeUndefined()
  })

  test("hands out the typesetter it was given", () => {
    const typeset: TMathTypeset = {
      svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
      width: 1,
      height: 1,
      depth: 0,
    }
    setMathTypesetter(() => typeset)
    expect(getMathTypesetter()?.("x")).toBe(typeset)
  })

  test("loads MathJax and typesets LaTeX into an svg measured in em", async () => {
    expect(await loadMathTypesetter()).toBe(true)
    const typeset = getMathTypesetter()?.("\\int \\limits ^{x=3}_{x=0}xdx=")
    expect(typeset?.svg.tagName).toBe("svg")
    expect(typeset?.height).toBeGreaterThan(typeset!.depth)
    expect(typeset?.depth).toBeGreaterThan(0)
    expect(typeset?.width).toBeGreaterThan(0)
  })

  test("gives a fresh svg on each call, so two renders never share a node", async () => {
    await loadMathTypesetter()
    const typesetter = getMathTypesetter()!
    expect(typesetter("x^{2}")?.svg).not.toBe(typesetter("x^{2}")?.svg)
  })

  test("tells its listeners when a typesetter is set, until they unsubscribe", () => {
    const listener = jest.fn()
    const unsubscribe = onMathTypesetterLoaded(listener)
    setMathTypesetter(() => undefined)
    unsubscribe()
    setMathTypesetter(() => undefined)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test("tells its listeners once MathJax is loaded", async () => {
    const listener = jest.fn()
    const unsubscribe = onMathTypesetterLoaded(listener)
    await loadMathTypesetter()
    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)
  })

  test("keeps a typesetter set while MathJax was still loading", async () => {
    const loading = loadMathTypesetter()
    const own = () => undefined
    setMathTypesetter(own)
    await loading
    await new Promise((resolve) => setTimeout(resolve))
    expect(getMathTypesetter()).toBe(own)
  })

  test("typesets nothing for LaTeX MathJax cannot parse", async () => {
    await loadMathTypesetter()
    expect(getMathTypesetter()?.("\\frac{1}{")).toBeUndefined()
  })

  test("typesets nothing, rather than throwing, while the glyphs of a formula are fetched", async () => {
    await loadMathTypesetter()
    expect(() => getMathTypesetter()?.("\\mathbb{R}")).not.toThrow()
    expect(getMathTypesetter()?.("\\mathfrak{g}")).toBeUndefined()
  })

  test("tells its listeners once the glyphs are there, then typesets with them", async () => {
    await loadMathTypesetter()
    const fetched = new Promise<void>((resolve) => {
      const unsubscribe = onMathTypesetterLoaded(() => {
        unsubscribe()
        resolve()
      })
    })
    expect(getMathTypesetter()?.("\\text{périmètre}")).toBeUndefined()
    await fetched
    const typeset = getMathTypesetter()?.("\\text{périmètre}")
    expect(typeset?.svg.tagName).toBe("svg")
    // a glyph the font lacks is drawn as text in the font of the page
    expect(typeset?.svg.querySelector("text")).toBeNull()
  })

  test("fetches every glyph file a formula needs before telling its listeners, once", async () => {
    await loadMathTypesetter()
    const listener = jest.fn()
    const unsubscribe = onMathTypesetterLoaded(listener)
    // three glyph files: cyrillic, sans-serif and monospace
    const latex = "\\text{Жук} + \\mathsf{A} + \\mathtt{x}"
    expect(getMathTypesetter()?.(latex)).toBeUndefined()
    expect(getMathTypesetter()?.(latex)).toBeUndefined()
    await new Promise<void>((resolve) => {
      const stop = onMathTypesetterLoaded(() => {
        stop()
        resolve()
      })
    })
    unsubscribe()
    expect(listener).toHaveBeenCalledTimes(1)
    expect(getMathTypesetter()?.(latex)?.svg.querySelector("text")).toBeNull()
  })
})
