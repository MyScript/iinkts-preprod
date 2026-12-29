import type { TIIChangesCommitted, TInteractiveInkCanvasOptions, TStroke } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

/** The server detects a gesture after a round trip: the user may have gone on writing meanwhile */
describe("InteractiveInkCanvas gesture detected late", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas
  let word: TStroke
  let scratch: TStroke
  let next: TStroke

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.client.undo = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    ;[word, scratch, next] = [buildIIStroke(), buildIIStroke(), buildIIStroke()]
    await canvas.addSymbol(word)
    await canvas.addSymbol(scratch)
    await canvas.addSymbol(next)
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const detectScratch = () =>
    canvas.gesture.apply({
      gestureType: "SCRATCH",
      gestureStrokeId: scratch.id,
      strokeIds: [word.id],
      strokeBeforeIds: [],
      strokeAfterIds: [],
    })
  const ids = () => canvas.model.symbols.map((s) => s.id)

  test("undo takes back the gesture, then the stroke written after it, never showing the gesture stroke", async () => {
    await detectScratch()
    expect(ids()).toEqual([next.id])

    await canvas.undo()
    expect(ids()).toEqual([word.id, next.id])
    await canvas.undo()
    expect(ids()).toEqual([word.id])
    await canvas.undo()
    expect(ids()).toEqual([])
    expect(canvas.history.context.canUndo).toBe(false)
  })

  test("the changes committed never retract the stroke written after it", async () => {
    const commits: TIIChangesCommitted[] = []
    canvas.event.addChangesCommittedListener((commit) => commits.push(commit))

    await detectScratch()

    const erased = commits.flatMap(({ changes }) => (changes.erased ?? []).map((s) => s.id))
    expect(erased).toEqual([scratch.id, word.id])
  })
})
