import type { TInteractiveInkCanvasOptions, TPointerInfo } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIICircle } from "../../helpers"

/** A stroke written over a shape or converted content waits for the server to tell whether it is a gesture */
describe("InteractiveInkCanvas gesture detection failure", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    await canvas.addSymbol(buildIICircle({ center: { x: 10, y: 10 }, radius: 10 }))
    // Adding the shape calls it with no stroke
    jest.mocked(canvas.client.addStrokes).mockClear()
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  test("a stroke written over a shape is sent all the same when the server fails to tell if it is a gesture", async () => {
    canvas.client.recognizeGesture = jest.fn(() => Promise.reject(new Error("connection lost")))
    const at = (x: number) => ({ pointer: { x, y: 10, dt: x, p: 1 }, pointerType: "pen" }) as TPointerInfo

    canvas.writer.start(at(5))
    await canvas.writer.end(at(15))

    const written = canvas.model.symbols[1]
    expect(canvas.client.recognizeGesture).toHaveBeenCalledTimes(1)
    expect(canvas.client.addStrokes).toHaveBeenCalledTimes(1)
    expect(canvas.client.addStrokes).toHaveBeenCalledWith([expect.objectContaining({ id: written.id })], true)
    expect(canvas.hasOperation("Applying gesture")).toBe(false)
  })
})
