import type { TInkCanvas, TInteractiveInkCanvas } from "@/canvas"
import type { TPoint, TSegment } from "@/core"
import { BoxOps, computeDistanceBetweenPointAndSegment, computeDistanceSquared, OBBOps, type TOBB } from "@/core"
import type { TPointerInfo } from "@/grabber"
import { PointerEventGrabber } from "@/grabber"
import type { TIIHistoryChanges } from "@/history"
import { LoggerCategory, LoggerManager } from "@/logger"
import type { SVGRenderer } from "@/renderer"
import type { TEraser, TMath, TSymbol, TSymbolChar, TText } from "@/symbol"
import { EraserOps, isMath, isText } from "@/symbol"
import { MathUtil, SymbolGeometry, symbolRegistry } from "@/symbol-utils"

import { TypesetMathEraser } from "./TypesetMathEraser"

type TUpdatedSymbols = NonNullable<TIIHistoryChanges["updated"]>

/**
 * @group Manager
 */
export type THittable = {
  bounds: TOBB
  vertices: TPoint[]
  edges: TSegment[]
}

/**
 * @group Manager
 */
export class EraseManager {
  #logger = LoggerManager.getLogger(LoggerCategory.WRITE)
  grabber: PointerEventGrabber
  canvas: TInteractiveInkCanvas | TInkCanvas

  eraserWidth = 5
  currentEraser?: TEraser
  deletingIds: Set<string>
  charsToDelete: Map<string, Set<string>> = new Map()
  /**
   * The parts of each typeset math the gesture ran over, by their path in the formula: a redraw
   * during the gesture replaces the drawn nodes, not their place
   */
  mathUnitsToDelete: Map<string, number[][]> = new Map()
  /** Finds and erases the parts of typeset math */
  typesetMath: TypesetMathEraser
  /** Locked symbols the current gesture ran over, so each refusal is reported once */
  refusedIds: Set<string> = new Set()

  constructor(canvas: TInteractiveInkCanvas | TInkCanvas) {
    this.#logger.info("constructor")
    this.canvas = canvas
    this.grabber = new PointerEventGrabber(canvas.configuration.grabber)
    this.deletingIds = new Set()
    this.typesetMath = new TypesetMathEraser(() => this.renderer.layer)
  }

  get renderer(): SVGRenderer {
    return this.canvas.renderer
  }

  #isTInteractiveInkCanvas(canvas: TInteractiveInkCanvas | TInkCanvas): canvas is TInteractiveInkCanvas {
    return "removeSymbols" in canvas && typeof canvas.removeSymbols === "function"
  }

  #isHitByPoint(symbol: TSymbol, point: TPoint, radius: number): boolean {
    // One `of()` call serves all three reads below: an unfrozen symbol (the plain-Ink branch loops
    // `IModel.strokes`, a never-frozen array — see SymbolStore.ts's the only freeze in `src/`) is
    // never cached, so three separate accessor calls would recompute the whole geometry three
    // times over on every pointermove instead of once.
    const { bounds, vertices, edges } = SymbolGeometry.of(symbol)
    const { x, y, width, height } = OBBOps.toBox(bounds)
    const expanded = {
      x: x - radius,
      y: y - radius,
      width: width + 2 * radius,
      height: height + 2 * radius,
    }
    if (!BoxOps.containsPoint(expanded, point)) {
      return false
    }
    if (edges.length === 0) {
      const squaredRadius = radius * radius
      return vertices.some((v) => computeDistanceSquared(point, v) <= squaredRadius)
    }
    return edges.some((edge) => computeDistanceBetweenPointAndSegment(point, edge) < radius)
  }

  /**
   * Records the parts of a typeset math the eraser runs over.
   * @returns False for a math not drawn typeset, which is then erased whole
   */
  #markMathParts(math: TMath, point: TPoint, radius: number): boolean {
    if (!this.typesetMath.rootOf(math)) {
      return false
    }
    const hit = this.typesetMath.partsUnder(math, [point], radius)
    if (hit.length) {
      const known = this.mathUnitsToDelete.get(math.id) ?? []
      const fresh = hit.filter((path) => !known.some((k) => k.join() === path.join()))
      const parts = [...known, ...fresh]
      this.mathUnitsToDelete.set(math.id, parts)
      this.deletingIds.add(math.id)
      this.typesetMath.showErasing(math, parts)
    }
    return true
  }

  /**
   * The LaTeX each partly erased math is left with; the ones erased of every leaf are added to
   * `symbolsToRemove`
   */
  #rebuildErasedMaths(canvas: TInteractiveInkCanvas, symbolsToRemove: string[]): Map<string, string> {
    const rewritten = new Map<string, string>()
    this.mathUnitsToDelete.forEach((parts, id) => {
      const math = canvas.model.getSymbol(id)
      if (!math || !isMath(math) || !this.typesetMath.rootOf(math)) {
        return
      }
      const latex = this.typesetMath.latexWithout(math, parts)
      if (latex === undefined) {
        symbolsToRemove.push(id)
      } else {
        rewritten.set(id, latex)
      }
    })
    return rewritten
  }

  /** A locked symbol is never erased; the first time a gesture runs over it, the refusal is reported */
  #refuseIfHit(symbol: TSymbol, point: TPoint, radius: number): void {
    if (
      this.refusedIds.has(symbol.id) ||
      !symbolRegistry.has(symbol.type) ||
      !this.#isHitByPoint(symbol, point, radius)
    ) {
      return
    }
    this.refusedIds.add(symbol.id)
    this.canvas.event.emitLockedRefused([symbol])
  }

  attach(layer: HTMLElement): void {
    this.grabber.attach(layer)
    this.grabber.onPointerDown = this.start.bind(this)
    this.grabber.onPointerMove = this.continue.bind(this)
    this.grabber.onPointerUp = this.end.bind(this)
    this.grabber.onPointerCancel = this.cancel.bind(this)
  }

  detach(): void {
    this.grabber.detach()
  }

  start(info: TPointerInfo): void {
    this.#logger.info("startErase", { info })
    this.currentEraser = EraserOps.create(this.eraserWidth)
    this.currentEraser.pointers.push(info.pointer)
    this.charsToDelete.clear()
    this.mathUnitsToDelete.clear()
    this.refusedIds.clear()
    this.renderer.drawSymbol(this.currentEraser!)
  }

  continue(info: TPointerInfo): void {
    this.#logger.info("continueErase", { info })
    if (!this.currentEraser) {
      throw new Error("Can't update current eraser because currentEraser is undefined")
    }
    this.currentEraser.pointers.push(info.pointer)
    this.renderer.drawSymbol(this.currentEraser)
    const currentPoint = info.pointer
    const radius = (this.currentEraser.style.width as number) / 2
    // Scans every symbol in the document regardless of type, so an integrator's custom symbol type
    // missing its util must not abort erasing for the whole document — skip it like a non-hit
    // instead of throwing.
    if (this.#isTInteractiveInkCanvas(this.canvas)) {
      this.canvas.model.symbols.forEach((s) => {
        if (s.locked) {
          this.#refuseIfHit(s, currentPoint, radius)
        } else if (isText(s)) {
          let hasHitChar = false
          s.chars.forEach((char) => {
            const { x, y, width, height } = char.bounds
            const expanded = {
              x: x - radius,
              y: y - radius,
              width: width + 2 * radius,
              height: height + 2 * radius,
            }
            if (BoxOps.containsPoint(expanded, currentPoint)) {
              if (!this.charsToDelete.has(s.id)) {
                this.charsToDelete.set(s.id, new Set())
              }
              this.charsToDelete.get(s.id)!.add(char.id)
              hasHitChar = true
            }
          })
          if (hasHitChar) {
            this.deletingIds.add(s.id)
            this.renderer.updateDeletingState(s, true)
          }
        } else if (isMath(s) && this.#markMathParts(s, currentPoint, radius)) {
          return
        } else if (
          symbolRegistry.has(s.type) &&
          symbolRegistry.getUtilFor(s).canErase(s) &&
          this.#isHitByPoint(s, currentPoint, radius)
        ) {
          this.deletingIds.add(s.id)
          this.renderer.updateDeletingState(s, true)
        }
      })
    } else {
      this.canvas.model.strokes.forEach((s) => {
        if (this.#isHitByPoint(s, currentPoint, radius)) {
          this.deletingIds.add(s.id)
          this.renderer.updateDeletingState(s, true)
        }
      })
    }
  }

  /**
   * Leaves only `chars` in `text`, and returns the change for the history. Not through
   * `updateSymbols`, which would slide the texts that follow on the row.
   */
  #shortenText(canvas: TInteractiveInkCanvas, text: TText, chars: TSymbolChar[]): TUpdatedSymbols {
    const draft = canvas.model.draftSymbol(text.id)
    if (!draft || !isText(draft)) {
      return []
    }
    draft.chars = chars
    canvas.typeset.setBounds(draft)
    canvas.model.commitSymbol(draft)
    this.renderer.drawSymbol(draft)
    return [{ before: text, after: canvas.model.getSymbol(text.id) ?? draft }]
  }

  async end(info: TPointerInfo): Promise<void> {
    this.#logger.info("finishErasing", { info })
    this.continue(info)

    this.renderer.removeSymbol(this.currentEraser!.id)
    if (this.#isTInteractiveInkCanvas(this.canvas)) {
      const canvas = this.canvas as TInteractiveInkCanvas
      const symbolsToRemove: string[] = []
      const rewrittenMaths = this.#rebuildErasedMaths(canvas, symbolsToRemove)
      const shortenedTexts: TUpdatedSymbols = []

      canvas.model.symbols.forEach((s) => {
        if (isText(s) && this.charsToDelete.has(s.id)) {
          const charIdsToDelete = this.charsToDelete.get(s.id)!
          const remainingChars = s.chars.filter((char) => !charIdsToDelete.has(char.id))

          if (remainingChars.length === 0) {
            // All chars deleted, remove the symbol
            symbolsToRemove.push(s.id)
          } else {
            shortenedTexts.push(...this.#shortenText(canvas, s, remainingChars))
          }
        } else if (this.deletingIds.has(s.id) && !this.mathUnitsToDelete.has(s.id)) {
          symbolsToRemove.push(s.id)
        }
      })

      if (shortenedTexts.length > 0) {
        canvas.history.push({ updated: shortenedTexts })
      }

      // One update per math, so each partial erase is one undo step
      for (const [id, latex] of rewrittenMaths) {
        await canvas.updateSymbols([id], (draft) => {
          if (isMath(draft)) {
            MathUtil.setLatex(draft, latex)
          }
        })
      }

      if (symbolsToRemove.length > 0) {
        await canvas.removeSymbols(symbolsToRemove)
      }

      this.deletingIds.clear()
      this.charsToDelete.clear()
      this.mathUnitsToDelete.clear()
    } else {
      this.canvas.removeStrokes([...this.deletingIds])
      this.deletingIds.clear()
    }
    this.currentEraser = undefined
  }

  /** Drops the erasing in progress, nothing is erased: its gesture was interrupted, `end` will not be called */
  cancel(): void {
    this.#logger.info("cancelErasing")
    if (this.currentEraser) {
      this.renderer.removeSymbol(this.currentEraser.id)
      this.currentEraser = undefined
    }
    const symbols = this.#isTInteractiveInkCanvas(this.canvas) ? this.canvas.model.symbols : this.canvas.model.strokes
    symbols
      .filter((s) => this.deletingIds.has(s.id))
      .forEach((s) => {
        if (isMath(s) && this.mathUnitsToDelete.has(s.id)) {
          this.typesetMath.showErasing(s, [])
        } else {
          this.renderer.updateDeletingState(s, false)
        }
      })
    this.deletingIds.clear()
    this.charsToDelete.clear()
    this.mathUnitsToDelete.clear()
  }
}
