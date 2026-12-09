import type { TInteractiveInkCanvas } from "@/canvas"
import { IIMathDiagnosticChecker, IIMathFunctionEvaluator, IIMathVariablePerBlockCanvas } from "@/components"
import { LoggerCategory, LoggerManager } from "@/logger"

import type { TMenuSubMenu } from "../items/SubMenuItem"
import { SubMenuItem } from "../items/SubMenuItem"

/** @group Menu */
export type TContextMathItemsConfig = {
  checkDiagnostic?: boolean
  checkExpression?: boolean
  editVariables?: boolean
  compute?: boolean
  evaluate?: boolean
  forceCompute?: boolean
  clearCheck?: boolean
}
/** @group Menu */
export type TContextMathConfig = boolean | TContextMathItemsConfig

/** Ids of the Math blocks the selected symbols belong to */
function selectedMathBlockIds(canvas: TInteractiveInkCanvas): string[] {
  return canvas.jiix
    .getBlocksForSymbols(canvas.model.symbolsSelected)
    .filter((s) => s.type === "Math")
    .map((s) => s.id)
}

/**
 * @group Menu
 * @remarks Menu contextuel Math - Opérations mathématiques sur les symboles
 */
export class MathContextMenu extends SubMenuItem {
  protected logger = LoggerManager.getLogger(LoggerCategory.MENU)

  readonly id: string
  readonly idEditVariables: string
  readonly idNumericalComputation: string
  readonly idCheckDiagnostic: string
  readonly idCheckExpression: string
  readonly idEvaluate: string
  readonly idForceCompute: string
  readonly idClearCheck: string

  constructor(canvas: TInteractiveInkCanvas, idPrefix = "ms-menu-context", itemsConfig?: TContextMathItemsConfig) {
    const enabled = (key: keyof TContextMathItemsConfig) => itemsConfig?.[key] !== false

    const id = `${idPrefix}-math`
    const idEditVariables = `${id}-variables`
    const idNumericalComputation = `${id}-numerical-computation`
    const idCheckDiagnostic = `${id}-check-diagnostic`
    const idCheckExpression = `${id}-check-expression`
    const idEvaluate = `${id}-evaluate`
    const idForceCompute = `${id}-force-compute`
    const idClearCheck = `${id}-clear-check`

    const config: TMenuSubMenu = {
      id: id,
      type: "submenu",
      label: canvas.i18n.t("menu.context.math"),
      position: "right",
      items: [],
    }

    if (enabled("checkDiagnostic")) {
      config.items.push({
        id: idCheckDiagnostic,
        type: "button",
        label: canvas.i18n.t("menu.context.math.checkDiagnostic"),
        action: async () => {
          this.logger.info("Check diagnostic clicked")
          try {
            const jiixBlockIds = canvas.jiix
              .getBlocksForSymbols(canvas.model.symbolsSelected)
              .filter((s) => s.type === "Math")
              .map((s) => s.id)
            if (jiixBlockIds.length === 0) {
              this.logger.warn("No block math selected")
              return
            }
            const checker = new IIMathDiagnosticChecker(canvas, jiixBlockIds)
            await checker.show()
          } catch (error) {
            this.logger.error("Error checking diagnostic:", error)
          }
        },
      })
    }

    if (enabled("checkExpression")) {
      config.items.push({
        id: idCheckExpression,
        type: "button",
        label: canvas.i18n.t("menu.context.math.checkExpression"),
        action: async () => {
          this.logger.info("Check expression clicked")
          // checkExpression reports its own errors through canvas.manageError
          await Promise.allSettled(
            selectedMathBlockIds(canvas).map((jiixBlockId) => canvas.math.checkExpression(jiixBlockId))
          )
        },
      })
    }

    if (enabled("editVariables")) {
      config.items.push({
        id: idEditVariables,
        type: "button",
        label: canvas.i18n.t("menu.context.math.editVariables"),
        action: async () => {
          const jiixBlockIds = canvas.jiix
            .getBlocksForSymbols(canvas.model.symbolsSelected)
            .filter((s) => s.type === "Math")
            .map((s) => s.id)
          if (jiixBlockIds.length === 0) {
            this.logger.warn("No block math selected")
            return
          }
          const variableCanvas = new IIMathVariablePerBlockCanvas(canvas, jiixBlockIds)
          await variableCanvas.show()
        },
      })
    }

    if (enabled("compute")) {
      config.items.push({
        id: idNumericalComputation,
        type: "button",
        label: canvas.i18n.t("menu.context.math.computeResult"),
        action: async () => {
          this.logger.info("Compute numerical result clicked")
          try {
            const jiixBlockIds = canvas.jiix
              .getBlocksForSymbols(canvas.model.symbolsSelected)
              .filter((s) => s.type === "Math")
              .map((s) => s.id)
            if (jiixBlockIds.length === 0) {
              this.logger.warn("No block math selected")
              return
            }
            await Promise.all(jiixBlockIds.map((jiixBlockId) => this.canvas.math.computeNumericalResult(jiixBlockId)))
          } catch (error) {
            this.logger.error("Error computing numerical result:", error)
          }
        },
      })
    }

    if (enabled("evaluate")) {
      config.items.push({
        id: idEvaluate,
        type: "button",
        label: canvas.i18n.t("menu.context.math.evaluateFunction"),
        action: async () => {
          this.logger.info("Evaluate function clicked")
          try {
            const jiixBlockIds = canvas.jiix
              .getBlocksForSymbols(canvas.model.symbolsSelected)
              .filter((s) => s.type === "Math")
              .map((s) => s.id)
            if (jiixBlockIds.length === 0) {
              this.logger.warn("No block math selected")
              return
            }
            const evaluator = new IIMathFunctionEvaluator(canvas, jiixBlockIds)
            await evaluator.show()
          } catch (error) {
            this.logger.error("Error evaluating function:", error)
          }
        },
      })
    }

    if (enabled("forceCompute")) {
      config.items.push({
        id: idForceCompute,
        type: "button",
        label: canvas.i18n.t("menu.context.math.forceCompute"),
        action: async () => {
          this.logger.info("Force compute clicked")
          const jiixBlockIds = canvas.jiix
            .getBlocksForSymbols(canvas.model.symbolsSelected)
            .filter((s) => s.type === "Math")
            .map((s) => s.id)
          if (jiixBlockIds.length === 0) {
            this.logger.warn("No block math selected")
            return
          }
          await canvas.math.forceCompute(jiixBlockIds)
        },
      })
    }

    if (enabled("clearCheck")) {
      config.items.push({
        id: idClearCheck,
        type: "button",
        label: canvas.i18n.t("menu.context.math.clearCheck"),
        action: () => {
          this.logger.info("Clear check clicked")
          canvas.math.clearCheck(selectedMathBlockIds(canvas))
        },
      })
    }

    super(config, canvas)
    this.id = id
    this.idEditVariables = idEditVariables
    this.idNumericalComputation = idNumericalComputation
    this.idCheckDiagnostic = idCheckDiagnostic
    this.idCheckExpression = idCheckExpression
    this.idEvaluate = idEvaluate
    this.idForceCompute = idForceCompute
    this.idClearCheck = idClearCheck
  }

  setMenuVisibility(
    show: boolean,
    {
      canEditVariables,
      canCompute,
      canEvaluate,
      canCheckExpression,
      hasDrawSolverOutputs,
      hasCheckBadge,
    }: {
      canEditVariables: boolean
      canCompute: boolean
      canEvaluate: boolean
      canCheckExpression?: boolean
      hasDrawSolverOutputs?: boolean
      hasCheckBadge?: boolean
    }
  ): void {
    const mathMenu = this.getElement()
    if (show) {
      mathMenu.style.removeProperty("display")
      const editVariablesButton = mathMenu.querySelector(`#${this.idEditVariables}`) as HTMLButtonElement
      const numericalComputationButton = mathMenu.querySelector(`#${this.idNumericalComputation}`) as HTMLButtonElement
      const checkDiagnosticButton = mathMenu.querySelector(`#${this.idCheckDiagnostic}`) as HTMLButtonElement
      const checkExpressionButton = mathMenu.querySelector(`#${this.idCheckExpression}`) as HTMLButtonElement
      const evaluateButton = mathMenu.querySelector(`#${this.idEvaluate}`) as HTMLButtonElement
      const forceComputeButton = mathMenu.querySelector(`#${this.idForceCompute}`) as HTMLButtonElement
      const clearCheckButton = mathMenu.querySelector(`#${this.idClearCheck}`) as HTMLButtonElement

      if (editVariablesButton) {
        editVariablesButton.style.setProperty("display", canEditVariables ? "inline-block" : "none")
      }
      if (numericalComputationButton) {
        numericalComputationButton.style.setProperty("display", canCompute ? "inline-block" : "none")
      }
      if (checkDiagnosticButton) {
        checkDiagnosticButton.style.setProperty("display", "inline-block")
      }
      if (checkExpressionButton) {
        checkExpressionButton.style.setProperty("display", canCheckExpression ? "inline-block" : "none")
      }
      if (evaluateButton) {
        evaluateButton.style.setProperty("display", canEvaluate ? "inline-block" : "none")
      }
      if (forceComputeButton) {
        forceComputeButton.style.setProperty("display", canCompute || hasDrawSolverOutputs ? "inline-block" : "none")
      }
      if (clearCheckButton) {
        clearCheckButton.style.setProperty("display", hasCheckBadge ? "inline-block" : "none")
      }
    } else {
      mathMenu.style.setProperty("display", "none")
    }
  }
}
