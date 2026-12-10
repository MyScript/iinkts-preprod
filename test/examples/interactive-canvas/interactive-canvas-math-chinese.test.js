import { test, expect } from "@playwright/test"
import { getCanvasSymbols, passModalKey, waitForConvertedEvent, waitForExportedEvent, writeStrokes } from "../helper"
import locator from "../locators"
import mathChinese from "../__dataset__/math_chinese"

test.describe("Interactive ink canvas math with Chinese characters", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(
      `${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/interactive-canvas/interactive_canvas_math_chinese.html`
    )
    await passModalKey(page)
  })

  test("should keep the Chinese characters in math and draw them with the text font once converted", async ({ page }) => {
    await Promise.all([waitForExportedEvent(page), writeStrokes(page, mathChinese.units.strokes)])
    // The whole expression, so that no stroke is still being recognized when converting
    await expect(page.locator("#math-labels .math-label")).toHaveText(["3米+2米=5米"], { timeout: 20 * 1000 })

    // Conversion reads the block each stroke is tagged with, which lands just after the label
    await expect
      .poll(async () => (await getCanvasSymbols(page)).every((s) => s.jiixBlockType === "Math"), { timeout: 20 * 1000 })
      .toBe(true)
    await Promise.all([waitForConvertedEvent(page), page.locator(locator.menu.action.convertBtn).click()])

    const math = (await getCanvasSymbols(page)).find((s) => s.type === "math")
    expect(math).toBeDefined()
    const chinese = page.locator(`[id="${math.id}"] tspan`, { hasText: "米" }).first()
    await expect(chinese).toHaveAttribute("font-family", "inherit")
    const digit = page.locator(`[id="${math.id}"] tspan`, { hasText: "3" }).first()
    await expect(digit).toHaveAttribute("font-family", /STIX/)
  })
})
