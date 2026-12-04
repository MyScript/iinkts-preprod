import type { TInkCanvasOptions, TStroke } from "@/iink"
import { DefaultInkCanvasConfiguration, InkCanvas, StrokeUtil } from "@/iink"

describe("InkCanvas metrics", () => {
  const options: TInkCanvasOptions = { configuration: DefaultInkCanvasConfiguration }

  const addStroke = (canvas: InkCanvas, id: string, creationTime: number): TStroke => {
    const stroke = StrokeUtil.createFromPartial({
      id,
      creationTime,
      pointers: [
        { x: 0, y: 0, dt: 0, p: 1 },
        { x: 10, y: 0, dt: 100, p: 1 },
      ],
    })
    canvas.model.addStroke(stroke)
    return stroke
  }

  test("measures every stroke of the model, in writing order", () => {
    const canvas = new InkCanvas(document.createElement("div"), options)
    addStroke(canvas, "b", 2000)
    addStroke(canvas, "a", 1000)

    expect(canvas.metrics().strokes.map((s) => s.id)).toEqual(["a", "b"])
  })

  test("measures only the given strokes", () => {
    const canvas = new InkCanvas(document.createElement("div"), options)
    addStroke(canvas, "a", 1000)
    addStroke(canvas, "b", 2000)

    expect(canvas.metrics(["a"]).strokes.map((s) => s.id)).toEqual(["a"])
  })

  test("passes the pause threshold through", () => {
    const canvas = new InkCanvas(document.createElement("div"), options)
    addStroke(canvas, "a", 1000)
    addStroke(canvas, "b", 1200)

    expect(canvas.metrics(undefined, { pauseThreshold: 100 }).pauses).toHaveLength(1)
  })
})
