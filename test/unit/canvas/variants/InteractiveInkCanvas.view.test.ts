import type { TInteractiveInkCanvasOptions, TView } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

describe("InteractiveInkCanvas view", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.waitForIdle = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    return canvas
  }

  /** jsdom lays nothing out: a screen matrix that scales by 2 then shifts by (100, 50) */
  const stubScreenMatrix = (canvas: InteractiveInkCanvas, matrix: DOMMatrix | null): void => {
    canvas.renderer.layer.getScreenCTM = () => matrix
  }
  const scaleAndShift = (): DOMMatrix => {
    const forward = { a: 2, b: 0, c: 0, d: 2, e: 100, f: 50 }
    const inverse = { a: 0.5, b: 0, c: 0, d: 0.5, e: -50, f: -25 }
    return { ...forward, inverse: () => inverse } as unknown as DOMMatrix
  }

  describe("view-changed", () => {
    test("is emitted with the new view when the canvas zooms", async () => {
      const canvas = await buildCanvas()
      const views: TView[] = []
      canvas.event.addViewChangedListener((view) => views.push(view))

      canvas.zoom(2)

      expect(views.at(-1)?.zoom).toBe(2)
    })

    test("is emitted when the view is moved from outside the canvas, on the renderer", async () => {
      const canvas = await buildCanvas()
      const views: TView[] = []
      canvas.event.addViewChangedListener((view) => views.push(view))

      canvas.renderer.setViewBox(10, 20, 300, 200)

      expect(views).toEqual([{ viewBox: { x: 10, y: 20, width: 300, height: 200 }, zoom: 1 }])
    })
  })

  describe("coordinates", () => {
    test("documentToClient maps a document point to the page through the screen matrix", async () => {
      const canvas = await buildCanvas()
      stubScreenMatrix(canvas, scaleAndShift())

      expect(canvas.documentToClient({ x: 10, y: 20 })).toEqual({ x: 120, y: 90 })
    })

    test("clientToDocument maps a page point back to the document", async () => {
      const canvas = await buildCanvas()
      stubScreenMatrix(canvas, scaleAndShift())

      expect(canvas.clientToDocument({ x: 120, y: 90 })).toEqual({ x: 10, y: 20 })
    })

    test("both answer undefined while the canvas is not laid out", async () => {
      const canvas = await buildCanvas()
      stubScreenMatrix(canvas, null)

      expect(canvas.documentToClient({ x: 0, y: 0 })).toBeUndefined()
      expect(canvas.clientToDocument({ x: 0, y: 0 })).toBeUndefined()
    })
  })
})
