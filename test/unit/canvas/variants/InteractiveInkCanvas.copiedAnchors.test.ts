import type { TAnchor, TEdge, TEdgeLine, TInteractiveInkCanvasOptions, TShape, TSymbol } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, EdgeUtil, InteractiveInkCanvas, SymbolType } from "@/iink"

import { buildIICircle, buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas anchors of copied edges", () => {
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
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.transformTranslate = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    canvas.renderer.layer.getScreenCTM = () => null
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const anchorTo = (symbolId: string): TAnchor => ({ symbolId, normalizedX: 0.5, normalizedY: 0.5 })
  const start = { x: 0, y: 0 }
  const end = { x: 200, y: 0 }
  const edges: [string, () => TEdge][] = [
    ["line", () => EdgeUtil.createLine(start, end)],
    ["polyline", () => EdgeUtil.createPolyLine([start, { x: 100, y: 50 }, end])],
    ["arc", () => EdgeUtil.createArc({ x: 100, y: 0 }, Math.PI, -Math.PI, 100, 100, 0)],
  ]

  /** Two shapes and an edge going from one to the other, first in the document */
  const addDiagram = async (buildEdge = edges[0][1]) => {
    const shapes = [start, end].map((center) => buildIICircle({ center, radius: 20 }))
    const edge = buildEdge()
    edge.startAnchor = { ...anchorTo(shapes[0].id), entryPoint: { x: 20, y: 0 } }
    edge.endAnchor = anchorTo(shapes[1].id)
    await canvas.addSymbols([edge, ...shapes])
    return { shapes, edge }
  }

  const copyAndPaste = async (symbols: TSymbol[]): Promise<TSymbol[]> => {
    canvas.select(symbols.map(({ id }) => id))
    canvas.copy()
    await canvas.paste()
    return canvas.model.symbolsSelected
  }
  const duplicate = (symbols: TSymbol[]): Promise<TSymbol[]> => canvas.duplicate(symbols)
  const copyings: [string, (symbols: TSymbol[]) => Promise<TSymbol[]>][] = [
    ["duplicate", duplicate],
    ["paste", copyAndPaste],
  ]
  const edgeOf = (symbols: TSymbol[]): TEdge => symbols.find((s) => EdgeUtil.isEdge(s)) as TEdge
  const shapesOf = (symbols: TSymbol[]): TShape[] => symbols.filter((s): s is TShape => s.type === SymbolType.Shape)

  describe.each(copyings)("%s", (_name, copy) => {
    test.each(edges)("should anchor the copy of a %s to the copied shapes", async (_kind, build) => {
      const { shapes, edge } = await addDiagram(build)

      const copies = await copy([edge, ...shapes])

      const copiedIds = shapesOf(copies).map(({ id }) => id)
      const { startAnchor, endAnchor } = edgeOf(copies)
      expect([startAnchor?.symbolId, endAnchor?.symbolId].sort()).toEqual([...copiedIds].sort())
      expect(startAnchor?.symbolId).not.toEqual(endAnchor?.symbolId)
      expect(startAnchor).toMatchObject({ normalizedX: 0.5, normalizedY: 0.5, entryPoint: { x: 20, y: 0 } })
      expect(canvas.model.getSymbol(edge.id)).toMatchObject({
        startAnchor: { symbolId: shapes[0].id },
        endAnchor: { symbolId: shapes[1].id },
      })
    })

    test("should drop the anchor to a shape that is not copied, and keep the other", async () => {
      const { shapes, edge } = await addDiagram()

      const copies = await copy([edge, shapes[1]])

      expect(edgeOf(copies).startAnchor).toBeUndefined()
      expect(edgeOf(copies).endAnchor?.symbolId).toEqual(shapesOf(copies)[0].id)
    })

    test("should not let the original shape drag the copied edge, but the copied shape", async () => {
      const { shapes, edge } = await addDiagram()
      const copies = await copy([edge, ...shapes])
      const copied = (): TEdgeLine => canvas.model.getSymbol(edgeOf(copies).id) as TEdgeLine
      const before = structuredClone(copied())

      await canvas.transform.translate.translate([canvas.model.getSymbol(shapes[0].id)!], 0, 300)
      expect(copied()).toEqual(before)

      const copiedShape = canvas.model.getSymbol(copied().startAnchor!.symbolId)!
      await canvas.transform.translate.translate([copiedShape], 0, 300)
      expect(copied().start.y).toBeCloseTo(before.start.y + 300)
    })

    // Its anchors name recognized blocks, which the copy shares with the original until the next sync
    test("should drop the anchors of the copy of an edge not converted yet", async () => {
      const stroke = buildIIStroke()
      stroke.jiixBlockType = "Edge"
      stroke.startAnchor = anchorTo("block-1")
      await canvas.addSymbol(stroke)

      const [copy1] = await copy([stroke])

      expect(copy1).not.toHaveProperty("startAnchor.symbolId")
      expect(canvas.model.getSymbol(stroke.id)).toHaveProperty("startAnchor.symbolId", "block-1")
    })
  })

  test("should anchor each paste to its own shapes, even once the originals are cut", async () => {
    const { shapes, edge } = await addDiagram()
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.select([edge, ...shapes].map(({ id }) => id))
    await canvas.cut()

    const pastes: TSymbol[][] = []
    for (let i = 0; i < 2; i++) {
      await canvas.paste()
      pastes.push(canvas.model.symbolsSelected)
    }

    pastes.forEach((copies) => {
      expect(shapesOf(copies).map(({ id }) => id)).toContain(edgeOf(copies).startAnchor?.symbolId)
    })
  })
})
