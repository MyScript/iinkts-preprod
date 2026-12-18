import { test, expect } from '@playwright/test'
import {
  writeStrokes,
  waitForExportedEvent,
  getCanvasExports,
  passModalKey
} from '../helper'
import rectangleShape from '../__dataset__/rectangleShape'
import line from '../__dataset__/line'

test.describe('Ink Canvas v2 Raw Content', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/canvas/canvas_v2_raw_content.html`)
    await passModalKey(page)
  })

  test('should have title', async ({ page }) => {
    await expect(page).toHaveTitle('Ink Canvas v2 Raw Content')
  })

  test('should display application/vnd.myscript.jiix into result', async ({ page }) => {
    await Promise.all([
      waitForExportedEvent(page),
      writeStrokes(page, [rectangleShape.strokes[0]])
    ])
    await Promise.all([
      waitForExportedEvent(page),
      writeStrokes(page, [rectangleShape.strokes[1]])
    ])
    await expect(page.locator('#result')).toHaveText(/.*application\/vnd\.myscript\.jiix.*/s)
    await expect(page.locator('#result')).toContainText('"type": "Raw Content"')
  })

  test('should recognize in the Latin language by default', async ({ page }) => {
    const [request] = await Promise.all([
      page.waitForRequest((req) => req.url().includes('/api/v4.0/iink/recognize') && req.method() === 'POST'),
      writeStrokes(page, line.strokes)
    ])
    expect(request.postDataJSON().configuration.lang).toEqual('mul_Latn')
    await expect(page.locator('#language-grid [data-value="mul_Latn"]')).toHaveAttribute('aria-checked', 'true')
  })

  test('should list the Seq2Seq Chinese languages first', async ({ page }) => {
    const tiles = page.locator('#language-grid [role="radio"]')
    await expect(tiles.nth(3)).toBeAttached()
    const codes = await tiles.evaluateAll((elements) => elements.map((element) => element.dataset.value))
    expect(codes.slice(0, 3)).toEqual(['zh', 'zh_Hans', 'zh_Hant'])
    expect(codes).toContain('zh_CN')
  })

  test('should pick the language in a grid showing what the multi-language entries replace', async ({ page }) => {
    // Servers before IIC-2346 do not tell which languages a multi-language entry replaces: added here
    await page.route('**/availableLanguageList*', async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      json.supports = { mul_Latn: ['en_US', 'fr_FR'].filter((code) => code in json.result) }
      await route.fulfill({ response, json })
    })
    await page.reload()
    const grid = page.locator('#language-grid')
    await grid.locator('.lg-trigger').click()
    await expect(grid.locator('[data-value="mul_Latn"]')).toContainText('Français (France)')
    await expect(grid.locator('[data-section="language"] [data-value="fr_FR"]')).toBeVisible()

    await grid.locator('.lg-filter').fill('FRANCAIS')
    await expect(grid.locator('[data-value="es_ES"]')).toBeHidden()

    const [request] = await Promise.all([
      page.waitForRequest((req) => req.url().includes('/api/v4.0/iink/recognize') && req.method() === 'POST'),
      (async () => {
        await grid.locator('[data-value="fr_FR"]').click()
        await expect(grid.locator('.lg-panel')).toBeHidden()
        await writeStrokes(page, line.strokes)
      })(),
    ])
    expect(request.postDataJSON().configuration.lang).toEqual('fr_FR')
    await expect(grid.locator('.lg-trigger')).toHaveText('Français (France)')
  })

  test.describe('Request sent', () => {
    let mimeTypeRequest = []
    const countMimeType = async (request) => {
      if (
        request.url().includes('api/v4.0/iink/recognize') &&
        request.method() === 'POST'
      ) {
        const headers = await request.allHeaders()
        mimeTypeRequest.push(headers.accept)
      }
    }

    test.beforeEach(async ({ page }) => {
      page.on('request', countMimeType)
      mimeTypeRequest = []
    })

    test.afterEach(async ({ page }) => {
      await page.removeListener('request', countMimeType)
    })

    test('should only request application/vnd.myscript.jiix by default', async ({
      page
    }) => {
      await Promise.all([
        waitForExportedEvent(page),
        writeStrokes(page, line.strokes)
      ])
      expect(mimeTypeRequest).toHaveLength(1)
      expect(mimeTypeRequest[0]).toContain('application/vnd.myscript.jiix')
    })
  })

  test.describe('Nav actions', () => {
    test('should clear', async ({ page }) => {
      await Promise.all([
        waitForExportedEvent(page),
        writeStrokes(page, line.strokes)
      ])
      expect(await getCanvasExports(page)).toBeDefined()

      const promisesResult = await Promise.all([
        waitForExportedEvent(page),
        page.locator('#clear').click()
      ])
      expect(promisesResult[0]).toBeNull()
      expect(await getCanvasExports(page)).toBeFalsy()
      await expect(page.locator('#result')).toHaveText('null')
    })

    test('should undo/redo', async ({ page }) => {
      await Promise.all([
        waitForExportedEvent(page),
        writeStrokes(page, [rectangleShape.strokes[0]])
      ])
      await Promise.all([
        waitForExportedEvent(page),
        writeStrokes(page, [rectangleShape.strokes[1]])
      ])

      expect(await page.evaluate("rootEl.iink.model.strokes")).toHaveLength(rectangleShape.strokes.length)

      await Promise.all([waitForExportedEvent(page), page.locator('#undo').click()])

      expect(await page.evaluate("rootEl.iink.model.strokes")).toHaveLength(rectangleShape.strokes.length - 1)

      await Promise.all([waitForExportedEvent(page), page.locator('#redo').click()])

      expect(await page.evaluate("rootEl.iink.model.strokes")).toHaveLength(rectangleShape.strokes.length)
    })
  })
})
