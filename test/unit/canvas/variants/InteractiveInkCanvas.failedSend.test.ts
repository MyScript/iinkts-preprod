import type { TInteractiveInkCanvasOptions, TPointerInfo, TStroke } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke, delay } from "../../helpers"

/**
 * The public methods change the page at once and do not wait for the server. A rejection left
 * unhandled fails the test by itself.
 */
describe("InteractiveInkCanvas strokes the client fails to send", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas
  let stroke: TStroke

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    stroke = buildIIStroke()
    await canvas.addSymbol(stroke)
    canvas.clearOperation("Recognizing")
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const failSending = () => {
    const fail = () => Promise.reject(new Error("socket closed"))
    canvas.client.addStrokes = jest.fn(fail)
    canvas.client.eraseStrokes = jest.fn(fail)
    canvas.client.replaceStrokes = jest.fn(fail)
  }

  const changes: [string, () => Promise<unknown>][] = [
    ["addSymbols", () => canvas.addSymbols([buildIIStroke()])],
    ["importPointEvents", () => canvas.importPointEvents([buildIIStroke()])],
    ["removeSymbol", () => canvas.removeSymbol(stroke.id)],
    ["removeSymbol of an id not on the page", () => canvas.removeSymbol("unknown")],
    ["removeSymbols", () => canvas.removeSymbols([stroke.id])],
    ["replaceSymbols", () => canvas.replaceSymbols([stroke], [buildIIStroke()])],
  ]

  test.each(changes)("%s should resolve and leave no Recognizing operation active", async (_name, change) => {
    failSending()

    await change()
    await delay(0)

    expect(canvas.hasOperation("Recognizing")).toBe(false)
  })

  test.each(changes)("%s should keep the Recognizing operation active once sent", async (_name, change) => {
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.client.replaceStrokes = jest.fn(() => Promise.resolve())

    await change()
    await delay(0)

    expect(canvas.hasOperation("Recognizing")).toBe(true)
  })

  test("addSymbols should not wait for the strokes to be sent", async () => {
    canvas.client.addStrokes = jest.fn(() => new Promise<void>(() => undefined))

    await expect(canvas.addSymbols([buildIIStroke()])).resolves.toHaveLength(1)
  })

  test("writing should keep the stroke on the page", async () => {
    failSending()
    const at = (x: number) => ({ pointer: { x, y: 10, dt: x, p: 1 }, pointerType: "pen" }) as TPointerInfo

    canvas.writer.start(at(5))
    await expect(canvas.writer.end(at(15))).resolves.toBeUndefined()

    expect(canvas.model.symbols).toHaveLength(2)
  })
})
