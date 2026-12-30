import type { TInteractiveInkCanvasOptions, TPointerInfo, TSymbolChar, TText } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke, buildIIText } from "../../helpers"

describe("InteractiveInkCanvas history of a partial text erase", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  let canvas: InteractiveInkCanvas

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())
    canvas.client.undo = jest.fn(() => Promise.resolve())
    await canvas.initialize()
    // jsdom measures no text
    canvas.typeset.setBounds = jest.fn()
  })

  afterEach(async () => {
    await canvas.destroy()
  })

  const addText = async (label: string, x = 0): Promise<TText> => {
    const chars: TSymbolChar[] = [...label].map((char, i) => ({
      id: `${label}-${char}`,
      label: char,
      color: "#000000",
      fontSize: 16,
      fontWeight: "normal",
      bounds: { x: x + i * 10, y: 0, width: 10, height: 10 },
    }))
    const text = buildIIText({ chars, point: { x, y: 10 }, boundingBox: { x, y: 0, width: 30, height: 10 } })
    await canvas.addSymbol(text)
    return text
  }

  /** Releases an eraser that ran over these characters, and these whole symbols */
  const erase = async (chars: [TText, string][], symbolIds: string[] = []): Promise<void> => {
    const away = { pointer: { x: 5000, y: 5000, dt: 0, p: 1 }, pointerType: "pen" } as TPointerInfo
    canvas.eraser.start(away)
    chars.forEach(([text, char]) =>
      canvas.eraser.charsToDelete.set(text.id, new Set([`${text.chars.map((c) => c.label).join("")}-${char}`]))
    )
    symbolIds.forEach((id) => canvas.eraser.deletingIds.add(id))
    await canvas.eraser.end(away)
  }

  const labelOf = (text: TText): string =>
    (canvas.model.getSymbol(text.id) as TText).chars.map(({ label }) => label).join("")

  test("should bring the erased characters back on undo, and erase them again on redo", async () => {
    const text = await addText("abc")

    await erase([[text, "b"]])
    expect(labelOf(text)).toBe("ac")

    await canvas.undo()
    expect(labelOf(text)).toBe("abc")

    await canvas.redo()
    expect(labelOf(text)).toBe("ac")
  })

  test("should record the texts one gesture ran over as a single step", async () => {
    const first = await addText("abc")
    const second = await addText("def", 100)

    await erase([
      [first, "a"],
      [second, "f"],
    ])
    expect([labelOf(first), labelOf(second)]).toEqual(["bc", "de"])

    await canvas.undo()
    expect([labelOf(first), labelOf(second)]).toEqual(["abc", "def"])
  })

  test("should announce the change", async () => {
    const text = await addText("abc")
    const onCommitted = jest.fn()
    canvas.event.addChangesCommittedListener(onCommitted)

    await erase([[text, "b"]])

    expect(onCommitted).toHaveBeenCalledTimes(1)
  })

  test("should undo a gesture that also removed a stroke back to the start", async () => {
    const text = await addText("abc")
    const stroke = buildIIStroke({ box: { x: 300, y: 300, width: 10, height: 10 } })
    await canvas.addSymbol(stroke)

    await erase([[text, "b"]], [stroke.id])
    expect(canvas.model.getSymbol(stroke.id)).toBeUndefined()

    await canvas.undo()
    await canvas.undo()
    expect(labelOf(text)).toBe("abc")
    expect(canvas.model.getSymbol(stroke.id)).toBeDefined()
  })
})
