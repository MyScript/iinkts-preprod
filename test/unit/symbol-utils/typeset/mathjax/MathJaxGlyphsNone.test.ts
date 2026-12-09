import { describe, expect, jest, test } from "@jest/globals"

import { getMathTypesetter, loadMathTypesetter } from "@/iink"

/**
 * What the single-file bundles get: rollup puts `MathJaxGlyphsNone` in place of `MathJaxGlyphs`, so
 * no glyph file is ever fetched.
 */
jest.mock("@/symbol-utils/typeset/mathjax/MathJaxGlyphs", () =>
  jest.requireActual("@/symbol-utils/typeset/mathjax/MathJaxGlyphsNone")
)

describe("MathJax without its glyph files", () => {
  test("typesets at once, drawing the glyphs its font lacks as text", async () => {
    await loadMathTypesetter()
    const typeset = getMathTypesetter()?.("\\text{périmètre} \\in \\mathbb{R}")
    expect(typeset?.svg.tagName).toBe("svg")
    expect(typeset?.svg.querySelectorAll("text").length).toBeGreaterThan(0)
  })
})
