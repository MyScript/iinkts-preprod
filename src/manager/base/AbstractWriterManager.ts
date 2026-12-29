import type { TInkCanvas, TInteractiveInkCanvas } from "@/canvas"
import type { TPointer } from "@/core"
import { RafCoalescer } from "@/dom"
import type { TPointerInfo } from "@/grabber"
import { PointerEventGrabber } from "@/grabber"
import { LoggerCategory, LoggerManager } from "@/logger"
import type { SVGRenderer } from "@/renderer"
import type { TStyle } from "@/style"
import type { TSymbol } from "@/symbol"
import { isStroke } from "@/symbol"
/**
 * @group Manager
 */
export abstract class AbstractWriterManager {
  #logger = LoggerManager.getLogger(LoggerCategory.WRITE)
  grabber: PointerEventGrabber
  canvas: TInteractiveInkCanvas | TInkCanvas
  currentSymbol?: TSymbol
  /** Where the browser expects the pen next, drawn ahead of the stroke until the next move. */
  protected predictedPointers?: TPointer[]
  #renderCoalescer = new RafCoalescer()

  detectGesture: boolean = true

  constructor(canvas: TInteractiveInkCanvas | TInkCanvas) {
    this.#logger.info("constructor")
    this.canvas = canvas
    this.grabber = new PointerEventGrabber(canvas.configuration.grabber)
  }

  get renderer(): SVGRenderer {
    return this.canvas.renderer
  }

  attach(layer: HTMLElement): void {
    this.grabber.attach(layer)
    this.grabber.onPointerDown = this.start.bind(this)
    this.grabber.onPointerMove = this.continue.bind(this)
    this.grabber.onPointerUp = this.end.bind(this)
    this.grabber.onPointerCancel = this.cancel.bind(this)
  }

  detach(): void {
    this.cancelScheduledRender()
    this.renderer.clearCurrentSymbolLayer()
    this.grabber.detach()
  }

  /**
   * Coalesces the redraw of the current symbol to at most once per animation frame: a pen reports
   * several samples per frame (more once coalesced samples are replayed), and the screen shows only
   * one of them.
   */
  protected scheduleRender(): void {
    this.#renderCoalescer.schedule(() => {
      if (this.currentSymbol) {
        this.renderer.drawCurrentSymbol(this.previewSymbol(this.currentSymbol))
      }
    })
  }

  protected cancelScheduledRender(): void {
    this.#renderCoalescer.cancel()
  }

  /**
   * What to draw for `symbol`: a stroke runs on through the predicted pointers. A copy, so nothing
   * predicted ever reaches the stroke that is stored and sent.
   */
  protected previewSymbol(symbol: TSymbol): TSymbol {
    if (!this.predictedPointers?.length || !isStroke(symbol)) {
      return symbol
    }
    return { ...symbol, pointers: [...symbol.pointers, ...this.predictedPointers] }
  }

  protected abstract createCurrentSymbol(
    pointer: TPointer,
    style: TStyle,
    pointerType: string,
    creationTime: number
  ): TSymbol
  protected abstract updateCurrentSymbol(pointer: TPointer): TSymbol

  start(info: TPointerInfo): void {
    this.#logger.info("startWriting", { info })
    const localPointer = info.pointer
    this.currentSymbol = this.createCurrentSymbol(
      localPointer,
      this.canvas.penStyle,
      info.pointerType,
      info.gestureStartTime
    )
    this.predictedPointers = undefined
    this.renderer.drawCurrentSymbol(this.currentSymbol!)
  }

  continue(info: TPointerInfo): void {
    this.#logger.info("continueWriting", { info })
    const localPointer = info.pointer
    this.currentSymbol = this.updateCurrentSymbol(localPointer)
    this.predictedPointers = info.predictedPointers
    this.scheduleRender()
  }

  abstract end(info: TPointerInfo): Promise<void>

  /** Drops the symbol being drawn: its gesture was interrupted, `end` will not be called */
  cancel(): void {
    this.#logger.info("cancelWriting")
    this.cancelScheduledRender()
    this.currentSymbol = undefined
    this.predictedPointers = undefined
    this.renderer.clearCurrentSymbolLayer()
  }
}
