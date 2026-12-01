import type { TPointer, TPointerInfo, TStroke, TStyle, TSymbol } from "@/iink"
import { AbstractWriterManager } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"
import { buildIIStroke } from "../../helpers"

class TestWriterManager extends AbstractWriterManager {
  protected createCurrentSymbol(_pointer: TPointer, style: TStyle): TSymbol {
    return buildIIStroke({ style })
  }
  protected updateCurrentSymbol(): TSymbol {
    return this.currentSymbol as TSymbol
  }
  async end(): Promise<void> {
    // no-op test double
  }
}

describe("AbstractWriterManager.ts", () => {
  let canvas: ReturnType<typeof createCanvasMock>
  let manager: TestWriterManager

  beforeEach(() => {
    canvas = createCanvasMock()
    manager = new TestWriterManager(asCanvas(canvas))
  })

  test("should expose renderer as a convenience getter for canvas.renderer", () => {
    expect(manager.renderer).toBe(canvas.renderer)
  })

  test("should wire the grabber callbacks and attach it to the layer on attach()", () => {
    const attachSpy = jest.spyOn(manager.grabber, "attach")
    const layer = document.createElement("div")

    manager.attach(layer)

    expect(attachSpy).toHaveBeenCalledWith(layer)
    expect(manager.grabber.onPointerDown).toBeInstanceOf(Function)
    expect(manager.grabber.onPointerMove).toBeInstanceOf(Function)
    expect(manager.grabber.onPointerUp).toBeInstanceOf(Function)
  })

  test("should detach the grabber on detach()", () => {
    const detachSpy = jest.spyOn(manager.grabber, "detach")

    manager.detach()

    expect(detachSpy).toHaveBeenCalledTimes(1)
  })

  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve))

  test("should create the current symbol and draw it on the overlay on start()", () => {
    const info = { pointer: { dt: 1, p: 1, x: 1, y: 1 } } as TPointerInfo

    manager.start(info)

    expect(manager.currentSymbol).toBeDefined()
    expect(canvas.renderer.drawCurrentSymbol).toHaveBeenCalledWith(manager.currentSymbol)
    expect(canvas.renderer.drawSymbol).not.toHaveBeenCalled()
  })

  test("should redraw the current symbol once per animation frame, however many moves came in", async () => {
    const info = { pointer: { dt: 1, p: 1, x: 1, y: 1 } } as TPointerInfo
    manager.start(info)
    ;(canvas.renderer.drawCurrentSymbol as jest.Mock).mockClear()

    manager.continue(info)
    manager.continue(info)
    manager.continue(info)
    expect(canvas.renderer.drawCurrentSymbol).not.toHaveBeenCalled()

    await nextFrame()
    expect(canvas.renderer.drawCurrentSymbol).toHaveBeenCalledTimes(1)
    expect(canvas.renderer.drawCurrentSymbol).toHaveBeenCalledWith(manager.currentSymbol)
  })

  test("should draw the predicted pointers ahead of the stroke without storing them", async () => {
    manager.start({ pointer: { dt: 1, p: 1, x: 1, y: 1 } } as TPointerInfo)
    const stroke = manager.currentSymbol as TStroke
    const stored = stroke.pointers.length
    const predictedPointers = [
      { dt: 30, p: 1, x: 40, y: 40 },
      { dt: 38, p: 1, x: 44, y: 44 },
    ]
    ;(canvas.renderer.drawCurrentSymbol as jest.Mock).mockClear()

    manager.continue({ pointer: { dt: 2, p: 1, x: 2, y: 2 }, predictedPointers } as TPointerInfo)
    await nextFrame()

    const drawn = (canvas.renderer.drawCurrentSymbol as jest.Mock).mock.calls[0][0] as TStroke
    expect(drawn.id).toBe(stroke.id)
    expect(drawn.pointers).toEqual([...stroke.pointers, ...predictedPointers])
    expect(stroke.pointers).toHaveLength(stored)

    // The next move predicts nothing: the stroke is drawn as it is, the old prediction forgotten
    manager.continue({ pointer: { dt: 3, p: 1, x: 3, y: 3 } } as TPointerInfo)
    await nextFrame()
    expect(canvas.renderer.drawCurrentSymbol).toHaveBeenLastCalledWith(manager.currentSymbol)
  })

  test("should drop a pending frame and empty the overlay on detach()", async () => {
    const info = { pointer: { dt: 1, p: 1, x: 1, y: 1 } } as TPointerInfo
    manager.start(info)
    manager.continue(info)
    ;(canvas.renderer.drawCurrentSymbol as jest.Mock).mockClear()

    manager.detach()
    await nextFrame()

    expect(canvas.renderer.clearCurrentSymbolLayer).toHaveBeenCalledTimes(1)
    expect(canvas.renderer.drawCurrentSymbol).not.toHaveBeenCalled()
  })
})
