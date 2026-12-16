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
  /** Which buttons the last {@link setMenuVisibility} showed, by button id */
  #buttonsShown = new Map<string, boolean>()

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
    if (!show) {
      mathMenu.style.setProperty("display", "none")
      return
    }
    mathMenu.style.removeProperty("display")
    this.#buttonsShown = new Map([
      [this.idEditVariables, canEditVariables],
      [this.idNumericalComputation, canCompute],
      [this.idCheckDiagnostic, true],
      [this.idCheckExpression, !!canCheckExpression],
      [this.idEvaluate, canEvaluate],
      [this.idForceCompute, canCompute || !!hasDrawSolverOutputs],
      [this.idClearCheck, !!hasCheckBadge],
    ])
    this.#applyButtonsShown()
  }

  /** Opening the submenu updates its items, and a button's own update would show it again */
  protected override updateItems(): void {
    super.updateItems()
    this.#applyButtonsShown()
  }

  #applyButtonsShown(): void {
    const mathMenu = this.getElement()
    this.#buttonsShown.forEach((shown, buttonId) => {
      mathMenu
        .querySelector<HTMLButtonElement>(`#${buttonId}`)
        ?.style.setProperty("display", shown ? "inline-block" : "none")
    })
  }
}
