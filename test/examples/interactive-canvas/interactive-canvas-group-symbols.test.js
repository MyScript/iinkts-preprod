import { test, expect } from "@playwright/test"
import { passModalKey, getCanvasSymbols, waitForSynchronizedEvent, writeStrokes } from "../helper"
import helloOneStroke from "../__dataset__/helloOneStroke"

const shifted = (dy) =>
  helloOneStroke.strokes.map((s) => ({ ...s, pointers: s.pointers.map((p) => ({ ...p, y: p.y + dy })) }))

const writeTwoStrokes = async (page) => {
  await Promise.all([waitForSynchronizedEvent(page), writeStrokes(page, helloOneStroke.strokes)])
  await Promise.all([waitForSynchronizedEvent(page), writeStrokes(page, shifted(150))])
  return getCanvasSymbols(page)
}

const selectWithMenu = async (page, ids) => {
  await page.evaluate((ids) => {
    rootEl.iink.select(ids)
    rootEl.iink.menu.context.show()
  }, ids)
  await expect(page.locator("#ms-menu-context-wrapper")).toBeVisible()
}

const selectedIds = (page) => page.evaluate(() => [...rootEl.iink.model.selectedIds].sort())

const interactGroup = (page) => page.locator('.ms-layer-rendering g[role="interact-elements-group"]')

test.describe("Interactive ink canvas group symbols", () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`${process.env.PATH_PREFIX ? process.env.PATH_PREFIX : ""}/examples/interactive-canvas/interactive_canvas_get_started.html`)
    await passModalKey(page)
  })

  test("groups from the context menu: one group id on both strokes, carried by their elements", async ({ page }) => {
    const [a, b] = await writeTwoStrokes(page)
    await selectWithMenu(page, [a.id, b.id])
    await expect(page.locator("#ms-menu-context-ungroup")).toBeHidden()

    await page.locator("#ms-menu-context-group").click()

    await expect.poll(async () => new Set((await getCanvasSymbols(page)).map((s) => s.groupId)).size).toBe(1)
    const [groupId] = (await getCanvasSymbols(page)).map((s) => s.groupId)
    expect(groupId).toBeTruthy()
    await expect(page.locator(`.ms-layer-rendering [group-id="${groupId}"]`)).toHaveCount(2)
  })

  test("selecting one member selects the whole group, and a drag moves both", async ({ page }) => {
    const [a, b] = await writeTwoStrokes(page)
    await page.evaluate((ids) => rootEl.iink.groupSymbols(ids), [a.id, b.id])
    await selectWithMenu(page, [a.id])
    expect(await selectedIds(page)).toEqual([a.id, b.id].sort())

    const box = await interactGroup(page).locator('[role="translate"]').boundingBox()
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await page.mouse.down()
    await page.mouse.move(box.x + box.width / 2 + 80, box.y + box.height / 2 + 40, { steps: 5 })
    await Promise.all([waitForSynchronizedEvent(page), page.mouse.up()])

    const moved = await getCanvasSymbols(page)
    moved.forEach((s) => expect(s.transform).not.toEqual(a.transform))
  })

  test("the lasso shows the whole group selected while it is dragged over one member", async ({ page }) => {
    const [a, b] = await writeTwoStrokes(page)
    await page.evaluate((ids) => rootEl.iink.groupSymbols(ids), [a.id, b.id])
    const memberB = page.locator(`.ms-layer-rendering #${b.id}`)
    await page.locator("#ms-menu-tool-select").click()

    const boxA = await page.locator(`.ms-layer-rendering #${a.id}`).boundingBox()
    const start = { x: boxA.x - 10, y: boxA.y - 10 }
    await page.mouse.move(start.x, start.y)
    await page.mouse.down()
    await page.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2, { steps: 5 })

    await expect(memberB).toHaveClass(/ms-selected/)

    await page.mouse.move(start.x + 2, start.y + 2, { steps: 5 })
    await expect(memberB).not.toHaveClass(/ms-selected/)

    await page.mouse.move(boxA.x + boxA.width / 2, boxA.y + boxA.height / 2, { steps: 5 })
    await page.mouse.up()
    expect(await selectedIds(page)).toEqual([a.id, b.id].sort())
  })

  test("Ctrl+Shift+G ungroups the selection", async ({ page }) => {
    const [a, b] = await writeTwoStrokes(page)
    await page.evaluate((ids) => rootEl.iink.groupSymbols(ids), [a.id, b.id])
    await selectWithMenu(page, [a.id])

    await page.keyboard.press("Control+Shift+G")

    await expect.poll(async () => (await getCanvasSymbols(page)).map((s) => s.groupId)).toEqual([undefined, undefined])
  })
})
