import type { TInteractiveInkCanvasOptions, TMath, TSymbol } from "@/iink"
import {
  CanvasTool,
  DecoratorKind,
  DefaultInteractiveInkCanvasConfiguration,
  InteractiveInkCanvas,
  loadMathTypesetter,
  setMathTypesetter,
} from "@/iink"

import { buildIICircle, buildIIDecorator, buildIIImage, buildIILine, buildIIMath, buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas right-click", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeAll(async () => {
    // jsdom has no layout, and the selection frame measures itself
    Object.defineProperty(global.SVGElement.prototype, "getBBox", {
      writable: true,
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    })
    await loadMathTypesetter()
  })
  afterAll(() => setMathTypesetter(undefined))

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    canvas.renderer.layer.getScreenCTM = () => null
    canvas.tool = CanvasTool.Select
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const rightClick = (target: Element) =>
    target.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 }))
  /** The innermost node drawn for a symbol, where a click really lands */
  const innermost = (symbol: TSymbol): Element => {
    let element: Element = canvas.renderer.getElementById(symbol.id)!
    while (element.lastElementChild) {
      element = element.lastElementChild
    }
    return element
  }
  const add = async <T extends TSymbol>(symbol: T): Promise<T> => {
    await canvas.addSymbol(symbol)
    canvas.unselectAll()
    return symbol
  }
  const buildFormula = (): TMath => {
    const math = buildIIMath("")
    math.latex = "\\sqrt{x+1}"
    return math
  }

  const symbols: [string, () => TSymbol][] = [
    ["an image", () => buildIIImage()],
    ["a formula", buildFormula],
    ["a stroke", () => buildIIStroke()],
    ["a shape", () => buildIICircle()],
    ["an edge", () => buildIILine()],
  ]

  test.each(symbols)("on %s should select it", async (_name, build) => {
    const symbol = await add(build())

    rightClick(innermost(symbol))

    expect([...canvas.model.selectedIds]).toEqual([symbol.id])
  })

  test("should find the symbol around a drawing that nests its own svg", async () => {
    const math = await add(buildFormula())
    const nested = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    canvas.renderer.getElementById(math.id)!.appendChild(nested)

    rightClick(nested)

    expect([...canvas.model.selectedIds]).toEqual([math.id])
  })

  test("on a decorator should select what it decorates", async () => {
    const stroke = await add(buildIIStroke())
    const decorator = buildIIDecorator(DecoratorKind.Underline)
    decorator.targetIds = [stroke.id]
    await add(decorator)

    rightClick(innermost(decorator))

    expect([...canvas.model.selectedIds]).toEqual([stroke.id])
  })

  test("beside the symbols should drop the selection and open the page menu", async () => {
    const stroke = await add(buildIIStroke())
    canvas.select([stroke.id])
    const show = jest.spyOn(canvas.menu.context, "show")
    show.mockClear()

    rightClick(canvas.renderer.layer)

    expect(canvas.model.selectedIds.size).toBe(0)
    expect(show).toHaveBeenCalled()
  })
})
