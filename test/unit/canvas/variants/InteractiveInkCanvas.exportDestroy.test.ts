import type { TExport, TInteractiveInkCanvasOptions, TJIIXExport } from "@/iink"
import { DefaultInteractiveInkCanvasConfiguration, InteractiveInkCanvas } from "@/iink"

import { buildIIStroke } from "../../helpers"

describe("InteractiveInkCanvas export interrupted by destroy", () => {
  global.fetch = jest.fn(() => Promise.resolve({ json: () => Promise.resolve({ result: {} }) })) as jest.Mock
  const JIIX = "application/vnd.myscript.jiix"
  const options: TInteractiveInkCanvasOptions = {
    configuration: JSON.parse(JSON.stringify(DefaultInteractiveInkCanvasConfiguration)),
  }
  const answer: TExport = { [JIIX]: { type: "Raw Content", id: "MainBlock", elements: [] } as unknown as TJIIXExport }
  let canvas: InteractiveInkCanvas
  let answerExport: (exports: TExport) => void

  beforeEach(async () => {
    canvas = new InteractiveInkCanvas(document.createElement("div"), options)
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve())
    canvas.client.export = jest.fn(() => new Promise<TExport>((resolve) => (answerExport = resolve)))
    // The real client answers the waiting requests with nothing when it is closed
    canvas.client.destroy = jest.fn(async () => answerExport({}))
    await canvas.initialize()
    canvas.model.addSymbol(buildIIStroke())
    jest.useFakeTimers()
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  const flush = () => jest.advanceTimersByTimeAsync(InteractiveInkCanvas.EXPORT_RETRY_DEBOUNCE_MS * 2)

  /** An export answered after the document changed: it waits to be asked again */
  const exportToRetry = async (): Promise<{ exported: Promise<TExport> }> => {
    const exported = canvas.export([JIIX])
    canvas.model.addSymbol(buildIIStroke())
    answerExport(answer)
    await jest.advanceTimersByTimeAsync(0)
    return { exported }
  }

  test("should end the exports waiting to be asked again, with nothing", async () => {
    const settled = jest.fn()
    const { exported: first } = await exportToRetry()
    const { exported: second } = await exportToRetry()
    first.then(settled)
    second.then(settled)

    await canvas.destroy()
    await flush()

    expect(settled.mock.calls).toEqual([[{}], [{}]])
    expect(canvas.client.export).toHaveBeenCalledTimes(2)
  })

  test("should not ask again an export the server had not answered yet", async () => {
    const settled = jest.fn()
    canvas.export([JIIX]).then(settled)

    await canvas.destroy()
    await flush()

    expect(settled.mock.calls).toEqual([[{}]])
    expect(canvas.client.export).toHaveBeenCalledTimes(1)
  })

  test("should not write a late answer into the destroyed document", async () => {
    canvas.client.destroy = jest.fn(() => Promise.resolve())
    const exported = canvas.export([JIIX])

    await canvas.destroy()
    answerExport(answer)

    await expect(exported).resolves.toEqual(answer)
    expect(canvas.model.exports).toBeUndefined()
  })

  test("should end the synchronization waiting for the export", async () => {
    const settled = jest.fn()
    canvas.synchronizer.synchronize().then(settled)
    await jest.advanceTimersByTimeAsync(0)
    canvas.model.addSymbol(buildIIStroke())
    answerExport(answer)
    await jest.advanceTimersByTimeAsync(0)

    await canvas.destroy()
    await flush()

    expect(settled).toHaveBeenCalledTimes(1)
  })

  test("should end the conversion waiting for the export, and add nothing", async () => {
    const settled = jest.fn()
    canvas.convert(canvas.model.symbols).then(settled, settled)
    await jest.advanceTimersByTimeAsync(0)
    canvas.model.addSymbol(buildIIStroke())
    answerExport(answer)
    await jest.advanceTimersByTimeAsync(0)

    await canvas.destroy()
    await flush()

    expect(settled.mock.calls).toEqual([[undefined]])
    expect(canvas.model.symbols).toEqual([])
  })
})
