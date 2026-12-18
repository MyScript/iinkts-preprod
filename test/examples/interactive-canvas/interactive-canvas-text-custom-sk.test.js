import { test, expect } from "@playwright/test"
import { passModalKey, writeStrokes, waitForExportedEvent } from "../helper"
import helloOneStroke from "../__dataset__/helloOneStroke"

test.describe("Interactive ink canvas Custom SK", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/interactive-canvas/interactive_canvas_text_custom_sk.html`)
    await passModalKey(page)
  })

  test("should have title", async ({ page }) => {
    await expect(page).toHaveTitle("Interactive Ink Canvas Custom SK")
  })

  test("should recognize only the allowed characters while the filter is on", async ({ page }) => {
    const sentSessionStarts = []
    page.on("websocket", (ws) =>
      ws.on("framesent", (frame) => {
        const message = JSON.parse(String(frame.payload))
        if (message.type === "initSession") sentSessionStarts.push(message)
      })
    )

    await test.step("should recognize every character without the filter", async () => {
      await Promise.all([waitForExportedEvent(page), writeStrokes(page, helloOneStroke.strokes)])
      await expect(page.locator("#result")).toHaveText(helloOneStroke.exports["text/plain"].at(-1))
    })

    await test.step("should start a session with the custom-sk and recognize only its characters", async () => {
      await page.locator("#customSkContent").fill("elo")
      await page.locator("label.toggle").click()
      await expect(page.locator("#result")).toHaveText(/^[ elo]+$/, { timeout: 15000 })
      expect(sentSessionStarts.at(-1).configuration.text.configuration["custom-sk"]).toEqual({
        type: "Enabled Subset",
        content: "elo",
      })
    })

    await test.step("should recognize every character again once the filter is off", async () => {
      await page.locator("label.toggle").click()
      await expect(page.locator("#result")).toHaveText(helloOneStroke.exports["text/plain"].at(-1), { timeout: 15000 })
      expect(sentSessionStarts.at(-1).configuration.text.configuration["custom-sk"]).toBeUndefined()
    })
  })
})
