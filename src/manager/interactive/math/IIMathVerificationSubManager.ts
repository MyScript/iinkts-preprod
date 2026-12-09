import type { TInteractiveInkCanvas } from "@/canvas"
import type { TMathCheckResult } from "@/client"
import { getMathDiagnosticMessage } from "@/client"
import { convertBoundingBoxMillimeterToPixel } from "@/core"
import { LoggerCategory } from "@/logger"

import { IIAbstractManager } from "../IIAbstractManager"
import { drawMathCheckBadge, removeMathCheckBadges, type TMathCheckVerdict } from "./MathCheckBadge"

/**
 * @group Manager
 */
export type TMathVerificationConfig = {
  /** Check every block the server offers `verification` for, after each change (iink server 4.6+) */
  autoCheck: boolean
  /** Draw a badge on the right of a checked block: ✓, ✗, or ? when a check asked for could not decide */
  showBadge: boolean
}

/**
 * @group Manager
 * @summary What asked for a check: the menu or the API (`manual`), or the check after each change (`auto`)
 */
export type TMathCheckOrigin = "manual" | "auto"

/**
 * @group Manager
 * @summary Detail of the `math-checked` event
 */
export type TMathCheckedEventDetail = {
  blockId: string
  /** Label of the block when it was checked */
  label: string
  result: TMathCheckResult
  origin: TMathCheckOrigin
}

/**
 * Sub-manager responsible for checking whether math expressions hold, and for the badge showing the verdict
 * @group Manager
 * @remarks A badge stays while its block keeps the label it was checked with: it follows the block at each
 * synchronization, and goes once the block is changed or erased, once clicked, or once {@link clear} removes it.
 */
export class IIMathVerificationSubManager extends IIAbstractManager {
  protected managerName = "IIMathVerificationSubManager"

  static readonly DEFAULT_CONFIG: TMathVerificationConfig = {
    autoCheck: false,
    showBadge: true,
  }

  #config: TMathVerificationConfig
  #verdicts = new Map<string, TMathCheckedEventDetail>()

  constructor(canvas: TInteractiveInkCanvas, config: Partial<TMathVerificationConfig> = {}) {
    super(canvas, LoggerCategory.MATH)
    this.#config = {
      ...IIMathVerificationSubManager.DEFAULT_CONFIG,
      ...config,
    }
    canvas.event.addSynchronizedListener(() => this.#followBlocks())
  }

  getConfig(): TMathVerificationConfig {
    return { ...this.#config }
  }

  updateConfig(config: Partial<TMathVerificationConfig>): void {
    this.logger.debug("updateConfig", config)
    this.#config = { ...this.#config, ...config }
    this.#drawBadges()
  }

  async check(jiixBlockId: string, origin: TMathCheckOrigin): Promise<TMathCheckResult> {
    this.logger.info("check", { jiixBlockId, origin })
    const result = await this.canvas.client.getDiagnostic(jiixBlockId, "verification")
    const detail: TMathCheckedEventDetail = {
      blockId: jiixBlockId,
      label: this.#labelOf(jiixBlockId) ?? "",
      result,
      origin,
    }
    this.#record(detail)
    this.canvas.event.emitMathChecked(detail)
    return result
  }

  /** Removes the badge of the given blocks, of every block without any */
  clear(jiixBlockIds?: string[]): void {
    this.logger.info("clear", { jiixBlockIds })
    const blockIds = jiixBlockIds ?? [...this.#verdicts.keys()]
    blockIds.forEach((blockId) => this.#forget(blockId))
  }

  /** A badge shows a verdict on the block */
  hasBadge(jiixBlockId: string): boolean {
    return this.#config.showBadge && this.#verdicts.has(jiixBlockId)
  }

  #record(detail: TMathCheckedEventDetail): void {
    const kept = this.#verdicts.get(detail.blockId)
    if (detail.origin === "auto" && verdictOf(detail.result) === "undetermined") {
      // Undecided after a change: show nothing, but keep what a check asked for still shows
      if (kept?.origin !== "manual" || kept.label !== detail.label) {
        this.#forget(detail.blockId)
      }
      return
    }
    this.#verdicts.set(detail.blockId, detail)
    this.#drawBadge(detail)
  }

  #followBlocks(): void {
    this.#verdicts.forEach((detail, blockId) => {
      if (this.#labelOf(blockId) !== detail.label) {
        this.#forget(blockId)
      }
    })
    this.#drawBadges()
  }

  #forget(blockId: string): void {
    this.#verdicts.delete(blockId)
    this.#removeBadges(blockId)
  }

  #drawBadges(): void {
    this.#removeBadges()
    this.#verdicts.forEach((detail) => this.#drawBadge(detail))
  }

  /** The layer badges are drawn in, missing until the renderer is initialized */
  get #layer(): Element | undefined {
    return this.renderer?.layer
  }

  #removeBadges(blockId?: string): void {
    if (this.#layer) {
      removeMathCheckBadges(this.#layer, blockId)
    }
  }

  #drawBadge(detail: TMathCheckedEventDetail): void {
    const box = this.#boxOf(detail.blockId)
    if (!this.#config.showBadge || !box || !this.#layer) {
      this.#removeBadges(detail.blockId)
      return
    }
    const { message } = getMathDiagnosticMessage(detail.result, this.canvas.i18n)
    drawMathCheckBadge(this.#layer, detail.blockId, box, verdictOf(detail.result), message, () =>
      this.clear([detail.blockId])
    )
  }

  #labelOf(jiixBlockId: string): string | undefined {
    return this.model.mathBlocks.find((block) => block.id === jiixBlockId)?.label
  }

  #boxOf(jiixBlockId: string) {
    const boundingBox = this.model.mathBlocks.find((block) => block.id === jiixBlockId)?.["bounding-box"]
    return boundingBox && convertBoundingBoxMillimeterToPixel(boundingBox)
  }

  protected onDestroy(): void {
    this.#verdicts.clear()
    this.#removeBadges()
  }
}

function verdictOf(result: TMathCheckResult): TMathCheckVerdict {
  if (result === "IS_TRUE") {
    return "true"
  }
  return result === "IS_FALSE" ? "false" : "undetermined"
}
