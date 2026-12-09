import type { TInteractiveInkCanvas } from "@/canvas"
import { LoggerCategory } from "@/logger"

import { IIAbstractManager } from "../IIAbstractManager"
import type { IIMathComputationSubManager } from "./IIMathComputationSubManager"
import type { IIMathFunctionEvaluationSubManager } from "./IIMathFunctionEvaluationSubManager"
import type { IIMathVariableSubManager } from "./IIMathVariableSubManager"
import type { IIMathVerificationSubManager } from "./IIMathVerificationSubManager"

/**
 * @group Manager
 */
export type TMathBlockCapabilities = {
  canEditVariables: boolean
  canCompute: boolean
  canEvaluate: boolean
  /** The server offers `verification` for the block: {@link IIMathManager.checkExpression} can decide whether it holds */
  canCheckExpression: boolean
  hasDrawSolverOutputs: boolean
  /** A badge shows the verdict of a check: {@link IIMathManager.clearCheck} removes it */
  hasCheckBadge: boolean
}

/**
 * @group Manager
 * @remarks Derives and caches, per math block, which math operations are available (edit variables, compute, evaluate, manage solver output strokes).
 */
export class IIMathCapabilitiesSubManager extends IIAbstractManager {
  protected managerName = "IIMathCapabilitiesSubManager"

  #variables: IIMathVariableSubManager
  #computation: IIMathComputationSubManager
  #evaluation: IIMathFunctionEvaluationSubManager
  #verification: IIMathVerificationSubManager
  #cache: Map<string, Pick<TMathBlockCapabilities, "canEditVariables">> = new Map()

  constructor(
    canvas: TInteractiveInkCanvas,
    variables: IIMathVariableSubManager,
    computation: IIMathComputationSubManager,
    evaluation: IIMathFunctionEvaluationSubManager,
    verification: IIMathVerificationSubManager
  ) {
    super(canvas, LoggerCategory.MATH)
    this.#variables = variables
    this.#computation = computation
    this.#evaluation = evaluation
    this.#verification = verification
  }

  /**
   * Asks the server for the block's available actions and evaluables on every call: a block keeps its
   * id while its ink changes, so a cached answer would offer computing a block that no longer allows it.
   */
  async getBlockCapabilities(jiixBlockId: string): Promise<TMathBlockCapabilities> {
    this.logger.info("getBlockCapabilities", { jiixBlockId })
    const [actions, evaluables, variableCapabilities] = await Promise.all([
      this.canvas.client.getAvailableActions(jiixBlockId),
      this.#evaluation.getEvaluables(jiixBlockId),
      this.#getVariableCapabilities(jiixBlockId),
    ])
    return {
      ...variableCapabilities,
      canEvaluate: evaluables.length > 0,
      canCompute: actions?.includes("numerical-computation") ?? false,
      canCheckExpression: actions?.includes("verification") ?? false,
      hasDrawSolverOutputs: this.#computation.hasDrawSolverOutputs(jiixBlockId),
      hasCheckBadge: this.#verification.hasBadge(jiixBlockId),
    }
  }

  async #getVariableCapabilities(jiixBlockId: string): Promise<Pick<TMathBlockCapabilities, "canEditVariables">> {
    const cached = this.#cache.get(jiixBlockId)
    if (cached) {
      this.logger.debug("getBlockCapabilities", { jiixBlockId, source: "cache" })
      return cached
    }
    const variables = await this.#variables.getVariables(jiixBlockId)
    const capabilities = { canEditVariables: variables.length > 0 }
    this.#cache.set(jiixBlockId, capabilities)
    return capabilities
  }

  invalidateCache(jiixBlockId: string): void {
    if (jiixBlockId === "") {
      this.#cache.clear()
    } else {
      this.#cache.delete(jiixBlockId)
    }
  }
}
