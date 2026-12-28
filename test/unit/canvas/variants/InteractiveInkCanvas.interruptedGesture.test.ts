import type { TInteractiveInkCanvasOptions } from "@/iink"
import { CanvasTool, DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { LeftClickEventMock } from "../../__mocks__/EventMock"
import { buildIIStroke, delay } from "../../helpers"

type TPointerOptions = { id?: number; pointerType?: string; isPrimary?: boolean }

describe("InteractiveInkCanvas interrupted gesture", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.export = jest.fn(() => Promise.resolve({}))
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    canvas.renderer.layer.getScreenCTM = () => null
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const fire = (
    type: string,
    x: number,
    { id = 1, pointerType = "touch", isPrimary = true }: TPointerOptions = {}
  ): void => {
    const event = new LeftClickEventMock(type, { pointerType, clientX: x, clientY: x, pressure: 1 })
    event.pointerId = id
    Object.defineProperty(event, "isPrimary", { value: isPrimary })
    canvas.layers.rendering.dispatchEvent(event)
  }
  const pressCtrl = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Control", ctrlKey: true }))
  const releaseCtrl = () => window.dispatchEvent(new KeyboardEvent("keyup", { key: "Control" }))
  const writtenXs = () => canvas.model.symbols.map((s) => (s.type === "stroke" ? s.pointers.map((p) => p.x) : []))

  test("a second finger neither replaces the stroke of the first nor adds points to it", () => {
    fire("pointerdown", 1)
    fire("pointerdown", 50, { id: 2, isPrimary: false })
    fire("pointermove", 60, { id: 2, isPrimary: false })
    fire("pointerup", 70, { id: 2, isPrimary: false })
    fire("pointermove", 10)
    fire("pointerup", 20)

    expect(writtenXs()).toEqual([[1, 10, 20]])
    expect(canvas.hasOperation("Writing")).toBe(false)
  })

  test("the content still synchronizes after two fingers were down at once", async () => {
    fire("pointerdown", 1)
    fire("pointerdown", 50, { id: 2, isPrimary: false })
    fire("pointerup", 1)
    fire("pointerup", 50, { id: 2, isPrimary: false })
    const synchronized = jest.fn()

    void canvas.synchronize().then(synchronized)
    await delay(100)

    expect(synchronized).toHaveBeenCalledTimes(1)
  })

  test("a pen landing after the palm takes over", () => {
    fire("pointerdown", 1)
    fire("pointerdown", 50, { id: 2, pointerType: "pen" })
    fire("pointerup", 1)
    fire("pointerup", 60, { id: 2, pointerType: "pen" })

    expect(writtenXs()).toEqual([[50, 60]])
    expect(canvas.hasOperation("Writing")).toBe(false)
  })

  test("Ctrl pressed while writing drops the stroke and leaves nothing in progress", () => {
    fire("pointerdown", 1)
    pressCtrl()
    expect(canvas.tool).toBe(CanvasTool.Move)
    fire("pointerup", 10)
    releaseCtrl()
    fire("pointermove", 20)

    expect(canvas.tool).toBe(CanvasTool.Write)
    expect(canvas.hasOperation("Writing")).toBe(false)
    expect(canvas.writer.currentSymbol).toBeUndefined()
    expect(canvas.model.symbols).toEqual([])
  })

  test("Ctrl pressed while erasing removes the trail and erases nothing, then or later", async () => {
    const stroke = buildIIStroke({ box: { x: 0, y: 0, width: 20, height: 20 } })
    await canvas.addSymbol(stroke)
    canvas.tool = CanvasTool.Erase
    fire("pointerdown", 0)
    fire("pointermove", 10)
    expect(canvas.eraser.deletingIds.size).toBe(1)
    pressCtrl()
    releaseCtrl()

    expect(canvas.renderer.layer.querySelector("[type=eraser]")).toBeNull()
    expect(canvas.renderer.getElementById(stroke.id)?.classList.contains("ms-deleting")).toBe(false)
    fire("pointerdown", 500)
    fire("pointerup", 500)
    await delay(0)
    expect(canvas.model.symbolCount).toBe(1)
  })

  test("Ctrl pressed while selecting removes the selection rectangle", () => {
    canvas.tool = CanvasTool.Select
    fire("pointerdown", 1)
    fire("pointermove", 10)
    expect(canvas.renderer.layer.querySelector("#selecting-rect")).not.toBeNull()
    pressCtrl()
    releaseCtrl()

    expect(canvas.renderer.layer.querySelector("#selecting-rect")).toBeNull()
    expect(canvas.selector.startSelectionPoint).toBeUndefined()
  })

  test("destroying the canvas while writing arms no synchronization", async () => {
    const synchronize = jest.spyOn(canvas, "synchronize")
    canvas.client.event.emitContentChanged(canvas.history.context)
    fire("pointerdown", 1)

    await canvas.destroy()
    await delay(600)

    expect(synchronize).not.toHaveBeenCalled()
  })
})
