import type { TInteractiveInkCanvasOptions, TSymbol } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIICircle, buildIILine, buildIIStroke, buildIIText, delay } from "../../helpers"

/** The server only knows strokes: removing anything else concerns the page alone. */
describe("InteractiveInkCanvas removing a symbol", () => {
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
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    // jsdom measures no text
    canvas.typeset.setBounds = jest.fn()
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const add = async (symbol: TSymbol): Promise<void> => {
    await canvas.addSymbol(symbol)
    canvas.clearOperation("Recognizing")
  }

  const removals: [string, (id: string) => Promise<unknown>][] = [
    ["removeSymbol", (id) => canvas.removeSymbol(id)],
    ["removeSymbols", (id) => canvas.removeSymbols([id])],
  ]
  const nonStrokes: [string, () => TSymbol][] = [
    ["shape", () => buildIICircle()],
    ["edge", () => buildIILine()],
    ["text", () => buildIIText()],
  ]
  const cases = removals.flatMap(([method, remove]) =>
    nonStrokes.map(([type, build]) => ({ method, remove, type, build }))
  )

  test.each(cases)("$method of a $type should send nothing to the server", async ({ remove, build }) => {
    const symbol = build()
    await add(symbol)

    await remove(symbol.id)
    await delay(0)

    expect(canvas.model.symbols).toHaveLength(0)
    expect(canvas.client.eraseStrokes).not.toHaveBeenCalled()
  })

  test.each(cases)("$method of a $type should not start Recognizing", async ({ remove, build }) => {
    const symbol = build()
    await add(symbol)

    await remove(symbol.id)
    await delay(0)

    expect(canvas.hasOperation("Recognizing")).toBe(false)
  })

  test.each(removals)("%s of a stroke should erase it on the server", async (_name, remove) => {
    const stroke = buildIIStroke()
    await add(stroke)

    await remove(stroke.id)

    expect(canvas.client.eraseStrokes).toHaveBeenCalledWith([stroke.id])
    expect(canvas.hasOperation("Recognizing")).toBe(true)
  })
})
