import type { TIIChangesCommitted, TInteractiveInkCanvasOptions, TStroke } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas stacking order", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.waitForIdle = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.undo = jest.fn(() => Promise.resolve())
    canvas.client.redo = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    return canvas
  }

  const withStrokes = async (canvas: InteractiveInkCanvas): Promise<TStroke[]> => {
    const strokes = [buildIIStroke(), buildIIStroke(), buildIIStroke()]
    await canvas.addSymbols(strokes)
    return strokes
  }
  const modelIds = (canvas: InteractiveInkCanvas) => canvas.model.symbols.map((s) => s.id)
  const domIds = (canvas: InteractiveInkCanvas, ids: string[]) =>
    Array.from(canvas.renderer.layer.children)
      .map((el) => el.id)
      .filter((id) => ids.includes(id))

  test("changeOrderSymbols records each move as an update of the symbol's index", async () => {
    const canvas = await buildCanvas()
    const [a] = await withStrokes(canvas)
    const commits: TIIChangesCommitted[] = []
    canvas.event.addChangesCommittedListener((commit) => commits.push(commit))

    canvas.changeOrderSymbols([a], "last")

    const [{ changes }] = commits
    expect(changes.updated).toHaveLength(1)
    expect(changes.updated?.[0].before.index).toEqual(a.index)
    expect(changes.updated?.[0].after.index).toEqual(canvas.model.getSymbol(a.id)?.index)
    expect(Object.keys(changes)).toEqual(["updated"])
  })

  test("the document and the drawing follow the move", async () => {
    const canvas = await buildCanvas()
    const [a, b, c] = await withStrokes(canvas)

    canvas.changeOrderSymbols([a], "last")

    expect(modelIds(canvas)).toEqual([b.id, c.id, a.id])
    expect(domIds(canvas, [a.id, b.id, c.id])).toEqual([b.id, c.id, a.id])
  })

  test("undo and redo put the symbol back, in the document and in the drawing", async () => {
    const canvas = await buildCanvas()
    const [a, b, c] = await withStrokes(canvas)
    canvas.changeOrderSymbols([a], "last")

    await canvas.undo()
    expect(modelIds(canvas)).toEqual([a.id, b.id, c.id])
    expect(domIds(canvas, [a.id, b.id, c.id])).toEqual([a.id, b.id, c.id])

    await canvas.redo()
    expect(modelIds(canvas)).toEqual([b.id, c.id, a.id])
    expect(domIds(canvas, [a.id, b.id, c.id])).toEqual([b.id, c.id, a.id])
  })

  test("an erased symbol restored by undo goes back to its place, not on top", async () => {
    const canvas = await buildCanvas()
    const [a, b, c] = await withStrokes(canvas)
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    await canvas.removeSymbol(a.id)

    await canvas.undo()

    expect(modelIds(canvas)).toEqual([a.id, b.id, c.id])
    expect(domIds(canvas, [a.id, b.id, c.id])).toEqual([a.id, b.id, c.id])
  })
})
