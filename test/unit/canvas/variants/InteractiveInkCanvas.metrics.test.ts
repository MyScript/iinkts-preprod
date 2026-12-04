import type { TInteractiveInkCanvasOptions, TStroke } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas, StrokeUtil } from "@/iink"

import { buildIICircle } from "../../helpers"

describe("InteractiveInkCanvas metrics", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.renderer.drawSymbol = jest.fn()
    await canvas.initialize()
    return canvas
  }

  const addStroke = (
    canvas: InteractiveInkCanvas,
    id: string,
    creationTime: number,
    isSolverOutput = false
  ): TStroke => {
    const stroke = StrokeUtil.createFromPartial({
      id,
      creationTime,
      isSolverOutput,
      pointers: [
        { x: 0, y: 0, dt: 0, p: 1 },
        { x: 10, y: 0, dt: 100, p: 1 },
      ],
    })
    canvas.model.addSymbol(stroke)
    return stroke
  }

  test("measures every handwritten stroke of the model, leaving other symbols out", async () => {
    const canvas = await buildCanvas()
    addStroke(canvas, "b", 2000)
    addStroke(canvas, "a", 1000)
    canvas.model.addSymbol(buildIICircle())
    addStroke(canvas, "solver", 3000, true)

    expect(canvas.metrics().strokes.map((s) => s.id)).toEqual(["a", "b"])
  })

  test("measures only the given symbols", async () => {
    const canvas = await buildCanvas()
    addStroke(canvas, "a", 1000)
    addStroke(canvas, "b", 2000)

    expect(canvas.metrics(["b"]).strokes.map((s) => s.id)).toEqual(["b"])
  })

  test("passes the pause threshold through", async () => {
    const canvas = await buildCanvas()
    addStroke(canvas, "a", 1000)
    addStroke(canvas, "b", 1200)

    expect(canvas.metrics(undefined, { pauseThreshold: 100 }).pauses).toHaveLength(1)
  })
})
