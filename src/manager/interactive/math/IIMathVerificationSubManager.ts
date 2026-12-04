import type { TInteractiveInkCanvas } from "@/canvas"
import type { TMathCheckResult } from "@/client"
import { LoggerCategory } from "@/logger"

import { IIAbstractManager } from "../IIAbstractManager"

/**
 * @group Manager
 */
export type TMathVerificationConfig = {
  /** Check every block the server offers `verification` for, after each change (iink server 4.6+) */
  autoCheck: boolean
}

/**
 * Sub-manager responsible for checking whether math expressions hold
 * @group Manager
 */
export class IIMathVerificationSubManager extends IIAbstractManager {
  protected managerName = "IIMathVerificationSubManager"

  static readonly DEFAULT_CONFIG: TMathVerificationConfig = {
    autoCheck: false,
  }

  #config: TMathVerificationConfig

  constructor(canvas: TInteractiveInkCanvas, config: Partial<TMathVerificationConfig> = {}) {
    super(canvas, LoggerCategory.MATH)
    this.#config = {
      ...IIMathVerificationSubManager.DEFAULT_CONFIG,
      ...config,
    }
  }

  getConfig(): TMathVerificationConfig {
    return { ...this.#config }
  }

  updateConfig(config: Partial<TMathVerificationConfig>): void {
    this.logger.debug("updateConfig", config)
    this.#config = { ...this.#config, ...config }
  }

  async check(jiixBlockId: string): Promise<TMathCheckResult> {
    this.logger.info("check", { jiixBlockId })
    return this.canvas.client.getDiagnostic(jiixBlockId, "verification")
  }
}
