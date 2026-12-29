import type { TEdge, TInteractiveInkCanvasOptions, TPoint } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, EdgeUtil, InteractiveInkCanvas, SymbolGeometry } from "@/iink"

import { LeftClickEventMock } from "../../__mocks__/EventMock"
import { buildIICircle, delay } from "../../helpers"

/** Longer than an animation frame: the arc handles commit once per frame */
const FRAME = 40

describe("InteractiveInkCanvas history of an edge handle drag", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeAll(() => {
    // jsdom has no layout, and the selection frame measures itself
    Object.defineProperty(global.SVGElement.prototype, "getBBox", {
      writable: true,
      configurable: true,
      value: () => ({ x: 0, y: 0, width: 1, height: 1 }),
    })
  })

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    canvas.renderer.layer.getScreenCTM = () => null
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const fire = (target: Element, type: string, { x, y }: TPoint) =>
    target.dispatchEvent(new LeftClickEventMock(type, { pointerType: "pen", clientX: x, clientY: y, pressure: 1 }))

  /** Drags the handle `index` of the selected edge through `path`, released on its last point */
  const dragHandle = async (index: number, path: TPoint[]): Promise<void> => {
    const handle = canvas.selector.selectedGroup!.querySelectorAll("circle")[index]
    fire(handle, "pointerdown", path[0])
    for (const point of path) {
      fire(canvas.renderer.layer, "pointermove", point)
      await delay(FRAME)
    }
    fire(canvas.renderer.layer, "pointerup", path.at(-1)!)
    await delay(0)
  }

  const verticesOf = (edge: TEdge): TPoint[] =>
    SymbolGeometry.verticesOf(canvas.model.getSymbol(edge.id)!).map(({ x, y }) => ({ x, y }))

  const edges: [string, number, () => TEdge][] = [
    ["the end of a line", 1, () => EdgeUtil.createLine({ x: 0, y: 0 }, { x: 100, y: 0 })],
    [
      "a middle point of a polyline",
      1,
      () =>
        EdgeUtil.createPolyLine([
          { x: 0, y: 0 },
          { x: 50, y: 50 },
          { x: 100, y: 0 },
        ]),
    ],
    ["the end of an arc", 2, () => EdgeUtil.createArc({ x: 100, y: 100 }, Math.PI, -Math.PI, 50, 50, 0)],
    ["the middle of an arc", 1, () => EdgeUtil.createArc({ x: 100, y: 100 }, Math.PI, -Math.PI, 50, 50, 0)],
  ]
  const path = [
    { x: 150, y: 30 },
    { x: 180, y: 60 },
    { x: 200, y: 90 },
  ]

  test.each(edges)("dragging %s should be undone and redone in one step", async (_name, handle, build) => {
    const edge = build()
    await canvas.addSymbol(edge)
    canvas.select([edge.id])
    const before = verticesOf(edge)

    await dragHandle(handle, path)
    const after = verticesOf(edge)
    expect(after).not.toEqual(before)

    await canvas.undo()
    expect(verticesOf(edge)).toEqual(before)

    await canvas.redo()
    expect(verticesOf(edge)).toEqual(after)
  })

  test("undoing the drag of an end onto a shape should remove its anchor", async () => {
    const edge = EdgeUtil.createLine({ x: 0, y: 0 }, { x: 100, y: 0 })
    const circle = buildIICircle({ center: { x: 300, y: 300 }, radius: 40 })
    await canvas.addSymbols([edge, circle])
    canvas.select([edge.id])

    await dragHandle(1, [
      { x: 200, y: 200 },
      { x: 300, y: 300 },
    ])
    expect(canvas.model.getSymbol(edge.id)).toHaveProperty("endAnchor.symbolId", circle.id)

    await canvas.undo()
    expect(canvas.model.getSymbol(edge.id)).toMatchObject({ end: { x: 100, y: 0 } })
    expect(canvas.model.getSymbol(edge.id)).not.toHaveProperty("endAnchor.symbolId")
  })
})
