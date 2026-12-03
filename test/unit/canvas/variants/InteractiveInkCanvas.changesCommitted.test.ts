import type { TIIChangesCommitted, TInteractiveInkCanvasOptions, TStroke } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas changesCommitted", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  // jsdom lays nothing out: selecting measures the selection group
  Object.defineProperty(global.SVGElement.prototype, "getBBox", {
    writable: true,
    value: jest.fn().mockReturnValue({ x: 0, y: 0, width: 10, height: 10 }),
  })
  Object.defineProperty(global.SVGElement.prototype, "getScreenCTM", { writable: true, value: () => null })
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }

  const buildCanvas = async (): Promise<InteractiveInkCanvas> => {
    const canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.waitForIdle = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.client.replaceStrokes = jest.fn(() => Promise.resolve())
    canvas.client.clear = jest.fn(() => Promise.resolve())
    canvas.client.undo = jest.fn(() => Promise.resolve())
    canvas.client.redo = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    return canvas
  }

  const withStrokes = async (canvas: InteractiveInkCanvas, count = 2): Promise<TStroke[]> => {
    const strokes = Array.from({ length: count }, () => buildIIStroke())
    await canvas.addSymbols(strokes)
    return strokes
  }

  /** Runs an action and tells whether it changed the document and whether it said so. */
  const observe = async (
    canvas: InteractiveInkCanvas,
    action: () => unknown
  ): Promise<{ changed: boolean; commits: TIIChangesCommitted[] }> => {
    const commits: TIIChangesCommitted[] = []
    canvas.event.addChangesCommittedListener((commit) => commits.push(commit))
    const before = canvas.model.version
    await action()
    return { changed: canvas.model.version !== before, commits }
  }

  describe("completeness: every public action that changes the document commits its changes", () => {
    type TCase = [string, (canvas: InteractiveInkCanvas, strokes: TStroke[]) => unknown]
    const cases: TCase[] = [
      ["addSymbol", (c) => c.addSymbol(buildIIStroke())],
      ["addSymbols", (c) => c.addSymbols([buildIIStroke()])],
      ["updateSymbol", (c, [s]) => c.updateSymbol(s.id, { style: { color: "red" } })],
      ["updateSymbols", (c, [a, b]) => c.updateSymbols([a.id, b.id], { style: { color: "red" } })],
      ["lockSymbols", (c, [s]) => c.lockSymbols([s.id])],
      ["groupSymbols", (c, [a, b]) => c.groupSymbols([a.id, b.id])],
      ["replaceSymbols", (c, [s]) => c.replaceSymbols([s], [buildIIStroke()])],
      ["changeOrderSymbol", (c, [s]) => c.changeOrderSymbol(s, "last")],
      ["changeOrderSymbols", (c, [s]) => c.changeOrderSymbols([s], "last")],
      ["removeSymbol", (c, [s]) => c.removeSymbol(s.id)],
      ["removeSymbols", (c, [a, b]) => c.removeSymbols([a.id, b.id])],
      ["importPointEvents", (c) => c.importPointEvents([{ pointers: buildIIStroke().pointers }])],
      ["duplicate", (c, [s]) => c.duplicate([s])],
      [
        "paste",
        (c) => {
          c.copy()
          return c.paste()
        },
      ],
      [
        "cut",
        (c, [s]) => {
          c.select([s.id])
          return c.cut()
        },
      ],
      ["clear", (c) => c.clear()],
      [
        "clear with a locked symbol",
        async (c, [s]) => {
          await c.lockSymbols([s.id])
          return c.clear()
        },
      ],
      ["undo", (c) => c.undo()],
      [
        "redo",
        async (c) => {
          await c.undo()
          return c.redo()
        },
      ],
    ]

    test.each(cases)("%s", async (_name, action) => {
      const canvas = await buildCanvas()
      const strokes = await withStrokes(canvas)

      const { changed, commits } = await observe(canvas, () => action(canvas, strokes))

      expect(changed).toBe(true)
      expect(commits.length).toBeGreaterThan(0)
    })

    test("detects a change kept out of the history on purpose (addToHistory false)", async () => {
      const canvas = await buildCanvas()

      const { changed, commits } = await observe(canvas, () => canvas.addSymbols([buildIIStroke()], false))

      expect(changed).toBe(true)
      expect(commits).toHaveLength(0)
    })
  })

  describe("undo and redo", () => {
    test("undo commits the reversed changes once the document already reflects them", async () => {
      const canvas = await buildCanvas()
      const [stroke] = await withStrokes(canvas, 1)
      let presentWhenCommitted: boolean | undefined
      canvas.event.addChangesCommittedListener(() => {
        presentWhenCommitted = canvas.model.getSymbol(stroke.id) !== undefined
      })

      await canvas.undo()

      expect(presentWhenCommitted).toBe(false)
    })

    test("undo commits the reversed step, redo the step itself", async () => {
      const canvas = await buildCanvas()
      const [stroke] = await withStrokes(canvas, 1)
      const commits: TIIChangesCommitted[] = []
      canvas.event.addChangesCommittedListener((commit) => commits.push(commit))

      await canvas.undo()
      await canvas.redo()

      expect(commits.map((c) => c.changes)).toEqual([{ erased: [stroke] }, { added: [stroke] }])
    })
  })
})
