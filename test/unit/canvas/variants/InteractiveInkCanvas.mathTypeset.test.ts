import type { TInteractiveInkCanvasOptions, TMath } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas, setMathTypesetter } from "@/iink"

import { buildIIMath } from "../../helpers"

describe("InteractiveInkCanvas math typesetter", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  // jsdom lays nothing out: measuring a math reads its box
  Object.defineProperty(global.SVGElement.prototype, "getBBox", {
    writable: true,
    value: jest.fn().mockReturnValue({ x: 0, y: 0, width: 10, height: 10 }),
  })
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  const typesetter = () => ({
    svg: document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    width: 3,
    height: 2,
    depth: 0.5,
  })

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.waitForIdle = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    return canvas
  }

  const withLatex = (latex: string): TMath => {
    const math = buildIIMath()
    math.latex = latex
    return math
  }
  const drawnTypeset = (canvas: InteractiveInkCanvas, id: string) =>
    canvas.renderer.layer.querySelector(`[id="${id}"] svg`)

  beforeEach(() => setMathTypesetter(undefined))
  afterEach(() => setMathTypesetter(undefined))

  test("draws again, typeset, the math drawn before the typesetter was there", async () => {
    const canvas = await buildCanvas()
    const math = withLatex("x^{2}")
    canvas.model.addSymbol(math)
    canvas.renderer.drawSymbol(math)
    expect(drawnTypeset(canvas, math.id)).toBeNull()

    setMathTypesetter(typesetter)

    expect(drawnTypeset(canvas, math.id)).not.toBeNull()
    await canvas.destroy()
  })

  test("measures that math again, its box now the typeset one", async () => {
    const canvas = await buildCanvas()
    const math = withLatex("x^{2}")
    canvas.model.addSymbol(math)
    const updateBounds = jest.spyOn(canvas.typeset, "updateBounds")

    setMathTypesetter(typesetter)

    expect(updateBounds).toHaveBeenCalledWith(expect.objectContaining({ id: math.id }))
    await canvas.destroy()
  })

  test("changes nothing in the document: no history step, no changes-committed", async () => {
    const canvas = await buildCanvas()
    canvas.model.addSymbol(withLatex("x^{2}"))
    const committed = jest.fn()
    canvas.event.addChangesCommittedListener(committed)
    const stackSize = canvas.history.stack.length

    setMathTypesetter(typesetter)

    expect(committed).not.toHaveBeenCalled()
    expect(canvas.history.stack).toHaveLength(stackSize)
    await canvas.destroy()
  })

  test("leaves the math without LaTeX alone", async () => {
    const canvas = await buildCanvas()
    canvas.model.addSymbol(buildIIMath())
    const updateBounds = jest.spyOn(canvas.typeset, "updateBounds")

    setMathTypesetter(typesetter)

    expect(updateBounds).not.toHaveBeenCalled()
    await canvas.destroy()
  })

  test("stops listening once destroyed", async () => {
    const canvas = await buildCanvas()
    canvas.model.addSymbol(withLatex("x^{2}"))
    const updateBounds = jest.spyOn(canvas.typeset, "updateBounds")
    await canvas.destroy()

    setMathTypesetter(typesetter)

    expect(updateBounds).not.toHaveBeenCalled()
  })
})
