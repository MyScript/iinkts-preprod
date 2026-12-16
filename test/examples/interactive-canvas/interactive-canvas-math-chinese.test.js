import { test, expect } from "@playwright/test"
import {
  callCanvasExport,
  getCanvasSymbols,
  passModalKey,
  waitForConvertedEvent,
  waitForExportedEvent,
  writeStrokes,
} from "../helper"
import locator from "../locators"
import mathChinese from "../__dataset__/math_chinese"

const EXPRESSION = "3米+2米=5米"

const writeExpression = async (page) => {
  await Promise.all([waitForExportedEvent(page), writeStrokes(page, mathChinese.units.strokes)])
  // The whole expression, so that no stroke is still being recognized when converting
  await expect(page.locator("#math-labels .math-label")).toHaveText([EXPRESSION], { timeout: 20 * 1000 })
}

const convert = async (page) => {
  // Conversion reads the block each stroke is tagged with, which lands just after the label
  await expect
    .poll(async () => (await getCanvasSymbols(page)).every((s) => s.jiixBlockType === "Math"), { timeout: 20 * 1000 })
    .toBe(true)
  await Promise.all([waitForConvertedEvent(page), page.locator(locator.menu.action.convertBtn).click()])
}

test.describe("Interactive ink canvas math with Chinese characters", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(
      `${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/interactive-canvas/interactive_canvas_math_chinese.html`
    )
    await passModalKey(page)
  })

  test("should keep the Chinese characters in math and draw them with the text font once converted", async ({ page }) => {
    await writeExpression(page)
    await convert(page)

    const math = (await getCanvasSymbols(page)).find((s) => s.type === "math")
    expect(math).toBeDefined()
    // MathJax has no CJK glyph: it draws them as <text>, which take the text font
    const chinese = page.locator(`[id="${math.id}"] text`, { hasText: "米" }).first()
    await expect(chinese).toHaveAttribute("font-family", "inherit")
  })

  test("should keep the Chinese characters in the JIIX and SVG exports", async ({ page }) => {
    await writeExpression(page)

    const jiix = await callCanvasExport(page, "application/vnd.myscript.jiix")
    const math = jiix.elements.find((e) => e.type === "Math")
    expect(math.label).toEqual(EXPRESSION)

    // A Raw Content part has no LaTeX: the server answers without it, and the canvas goes on
    await expect(callCanvasExport(page, "application/x-latex")).resolves.toBeUndefined()

    await convert(page)
    const svg = await page.evaluate(() => rootEl.iink.exportAs("svg"))
    expect(svg).toContain("米")
    expect(svg).toContain('font-family="inherit"')
  })
})
