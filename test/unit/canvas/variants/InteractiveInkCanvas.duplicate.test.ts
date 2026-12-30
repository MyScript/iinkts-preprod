import type { TDecorator, TInteractiveInkCanvasOptions, TSymbol } from "@/iink"
import {
  DecoratorKind,
  DefaultInteractiveInkCanvasConfiguration,
  InteractiveInkCanvas,
  isDecorator,
  isStroke,
  OBBOps,
  SymbolGeometry,
} from "@/iink"

import { buildIIDecorator, buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas duplicate", () => {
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
    await canvas.initialize()
    canvas.renderer.layer.getScreenCTM = () => null
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const boxOf = (symbol: TSymbol) => OBBOps.toBox(SymbolGeometry.boundsOf(symbol))
  /** Two strokes side by side, underlined together */
  const addUnderlinedWord = async () => {
    const strokes = [0, 100].map((x) => buildIIStroke({ box: { x, y: 0, width: 50, height: 20 } }))
    const underline = buildIIDecorator(DecoratorKind.Underline)
    underline.targetIds = strokes.map(({ id }) => id)
    underline.targetBounds = OBBOps.fromBox({ x: 0, y: 0, width: 150, height: 20 })
    // First in the document: a decorator can come before what it decorates
    await canvas.addSymbols([underline, ...strokes])
    return { strokes, underline }
  }
  const copiedDecorators = (copies: TSymbol[]): TDecorator[] => copies.filter((s) => isDecorator(s))
  const copiedStrokeIds = (copies: TSymbol[]): string[] => copies.filter((s) => isStroke(s)).map(({ id }) => id)

  test("should decorate the copies with the copy of a decorator, not the originals again", async () => {
    const { underline } = await addUnderlinedWord()

    const copies = await canvas.duplicate()

    const [copy] = copiedDecorators(copies)
    expect(copy.id).not.toEqual(underline.id)
    expect(copy.targetIds).toEqual(copiedStrokeIds(copies))
    expect((canvas.model.getSymbol(underline.id) as TDecorator).targetIds).toEqual(underline.targetIds)
  })

  test("should place the copy of a decorator over the copied symbols", async () => {
    const { strokes, underline } = await addUnderlinedWord()

    const copies = await canvas.duplicate()

    const strokeCopy = copies.find((s) => isStroke(s))!
    const [copy] = copiedDecorators(copies)
    const offset = { x: boxOf(strokeCopy).x - boxOf(strokes[0]).x, y: boxOf(strokeCopy).y - boxOf(strokes[0]).y }
    expect(offset.y).toBeGreaterThan(0)
    expect(boxOf(copy).x - boxOf(underline).x).toBeCloseTo(offset.x)
    expect(boxOf(copy).y - boxOf(underline).y).toBeCloseTo(offset.y)
  })

  test("should fit the copy of a decorator to the targets that were copied", async () => {
    const { strokes, underline } = await addUnderlinedWord()

    const copies = await canvas.duplicate([strokes[1], underline])

    const [copy] = copiedDecorators(copies)
    const [strokeId] = copiedStrokeIds(copies)
    expect(copy.targetIds).toEqual([strokeId])
    expect(boxOf(copy).width).toBeLessThan(boxOf(underline).width)
    expect(boxOf(copy).x).toBeGreaterThan(boxOf(underline).x + 50)
  })

  test("should not copy a decorator without any of its targets", async () => {
    const { underline } = await addUnderlinedWord()
    const other = buildIIStroke({ box: { x: 500, y: 500, width: 10, height: 10 } })
    await canvas.addSymbol(other)

    const copies = await canvas.duplicate([other, underline])

    expect(copies).toHaveLength(1)
    expect(isStroke(copies[0])).toBe(true)
  })

  test("should select the copies but their decorators, which are never selected", async () => {
    await addUnderlinedWord()

    const copies = await canvas.duplicate()

    expect([...canvas.model.selectedIds].sort()).toEqual(copiedStrokeIds(copies).sort())
  })

  test("should leave out the strokes the math solver drew", async () => {
    const stroke = buildIIStroke()
    const output = buildIIStroke()
    output.isSolverOutput = true
    await canvas.addSymbols([stroke, output])

    const copies = await canvas.duplicate()

    expect(copies).toHaveLength(1)
    expect(canvas.model.symbolCount).toBe(3)
  })

  test("should undo the whole copy in one step", async () => {
    await addUnderlinedWord()
    await canvas.duplicate()
    expect(canvas.model.symbolCount).toBe(6)

    canvas.client.undo = jest.fn(() => Promise.resolve())
    await canvas.undo()

    expect(canvas.model.symbolCount).toBe(3)
  })
})
