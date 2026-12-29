import type { THistoryContext, TInteractiveInkCanvasOptions } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas history context after an undo or a redo", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.clear = jest.fn(() => Promise.resolve())
    canvas.client.undo = jest.fn(() => Promise.resolve())
    canvas.client.redo = jest.fn(() => Promise.resolve())
    await canvas.initialize()
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const isClearDisabled = (): boolean => {
    canvas.menu.update()
    return canvas.layers.root.querySelector<HTMLButtonElement>("#ms-menu-action-clear")!.disabled
  }

  test("Clear should be disabled once the only stroke is undone, and enabled once it is redone", async () => {
    await canvas.addSymbol(buildIIStroke())
    expect([canvas.history.context.empty, isClearDisabled()]).toEqual([false, false])

    await canvas.undo()
    expect([canvas.history.context.empty, isClearDisabled()]).toEqual([true, true])

    await canvas.redo()
    expect([canvas.history.context.empty, isClearDisabled()]).toEqual([false, false])
  })

  test("Clear should be enabled again once a clear is undone", async () => {
    await canvas.addSymbol(buildIIStroke())
    await canvas.clear()
    expect(isClearDisabled()).toBe(true)

    await canvas.undo()
    expect(isClearDisabled()).toBe(false)
  })

  test("changed should be emitted once per step, when the document already holds the change", async () => {
    await canvas.addSymbol(buildIIStroke())
    const seen: { canClear: boolean; canUndo: boolean; canRedo: boolean; symbolCount: number }[] = []
    canvas.event.addChangedListener((context) => {
      const { canClear, canUndo, canRedo } = context as THistoryContext & { canClear: boolean }
      seen.push({ canClear, canUndo, canRedo, symbolCount: canvas.model.symbolCount })
    })

    await canvas.undo()
    await canvas.redo()

    expect(seen).toEqual([
      { canClear: false, canUndo: false, canRedo: true, symbolCount: 0 },
      { canClear: true, canUndo: true, canRedo: false, symbolCount: 1 },
    ])
  })
})
