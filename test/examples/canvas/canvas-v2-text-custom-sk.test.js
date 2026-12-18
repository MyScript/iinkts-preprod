import { test, expect } from "@playwright/test"
import { writeStrokes, waitForExportedEvent, passModalKey } from "../helper"
import helloOneStroke from "../__dataset__/helloOneStroke"

const isRecognizeRequest = (req) => req.url().includes("/api/v4.0/iink/recognize") && req.method() === "POST"

test.describe("Ink Canvas v2 Text Custom SK", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/canvas/canvas_v2_text_custom_sk.html`)
    await passModalKey(page)
  })

  test("should have title", async ({ page }) => {
    await expect(page).toHaveTitle("Ink Canvas v2 Text Custom SK")
  })

  test("should recognize only the allowed characters while the filter is on", async ({ page }) => {
    await test.step("should recognize every character without the filter", async () => {
      const [request] = await Promise.all([
        page.waitForRequest(isRecognizeRequest),
        waitForExportedEvent(page),
        writeStrokes(page, helloOneStroke.strokes),
      ])
      expect(request.postDataJSON().configuration.text.configuration?.["custom-sk"]).toBeUndefined()
      await expect(page.locator("#result")).toHaveText(helloOneStroke.exports["text/plain"].at(-1))
    })

    await test.step("should send the custom-sk and recognize only its characters once the filter is on", async () => {
      await page.locator("#customSkContent").fill("elo")
      const [request] = await Promise.all([
        page.waitForRequest(isRecognizeRequest),
        page.locator("label.toggle").click(),
      ])
      expect(request.postDataJSON().configuration.text.configuration["custom-sk"]).toEqual({
        type: "Enabled Subset",
        content: "elo",
      })
      await expect(page.locator("#result")).not.toHaveText(helloOneStroke.exports["text/plain"].at(-1))
      await expect(page.locator("#result")).toHaveText(/^[ elo]+$/)
    })

    await test.step("should recognize every character again once the filter is off", async () => {
      await page.locator("label.toggle").click()
      await expect(page.locator("#result")).toHaveText(helloOneStroke.exports["text/plain"].at(-1))
    })
  })
})
