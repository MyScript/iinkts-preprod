import type { TInteractiveInkCanvas } from "@/canvas"
import type { TRecognitionWebSocketConfiguration } from "@/client"
import { IIMathCapabilitiesTable, IIMathVariableCanvas } from "@/components"
import type { TPartialDeep } from "@/core"
import type { TMathResultMode } from "@/manager"

import type { TMenuItemBase } from "../items/BaseMenuItem"
import type { TMenuRange } from "../items/RangeMenuItem"
import type { TMenuSelect } from "../items/SelectMenuItem"
import type { TMenuSubMenu, TSubMenuItems } from "../items/SubMenuItem"
import { SubMenuItem } from "../items/SubMenuItem"

/** @group Menu */
export type TMathActionItemsConfig = {
  autoCompute?: boolean
  autoCheck?: boolean
  resultMode?: boolean
  resultColor?: boolean
  showDependencies?: boolean
  highlightOnSelect?: boolean
  editVariables?: boolean
  capabilities?: boolean
  forceComputeAll?: boolean
  clearCheckAll?: boolean
  solver?: boolean | TMathSolverItemsConfig
}
/** @group Menu */
export type TMathActionConfig = boolean | TMathActionItemsConfig

/**
 * @group Menu
 * @remarks Solver settings shown in Math > Solver; each one is shown unless set to `false`
 */
export type TMathSolverItemsConfig = {
  angleUnit?: boolean
  fractionalDigits?: boolean
  decimalSeparator?: boolean
  roundingMode?: boolean
}

/**
 * @group Menu
 * @remarks Wait after the last move of the fractional digits slider before resynchronizing
 */
export const MATH_SOLVER_DEBOUNCE_MS = 300

const SOLVER_ITEM_KEYS: (keyof TMathSolverItemsConfig)[] = [
  "angleUnit",
  "fractionalDigits",
  "decimalSeparator",
  "roundingMode",
]

type TWebSocketSolverConfiguration = NonNullable<NonNullable<TRecognitionWebSocketConfiguration["math"]>["solver"]>
type TSolverChange = TPartialDeep<TWebSocketSolverConfiguration>

class Debouncer {
  #timer?: ReturnType<typeof setTimeout>

  constructor(private readonly delay: number) {}

  schedule(callback: () => void): void {
    this.cancel()
    this.#timer = setTimeout(callback, this.delay)
  }

  cancel(): void {
    clearTimeout(this.#timer)
    this.#timer = undefined
  }
}

const isAutoVariableEnabled = (canvas: TInteractiveInkCanvas): boolean =>
  canvas.configuration.recognition.math?.solver?.["auto-variable-management"]?.enable === true

/** Every change resynchronizes the session: a failure is reported by the canvas error event, and
 * the menu update that follows realigns the widgets on the restored configuration. */
const changeSolver = (canvas: TInteractiveInkCanvas, solver: TSolverChange): void => {
  canvas.updateRecognitionConfiguration({ math: { solver } }).catch(() => undefined)
}

type TSolverSelect<T extends string> = TMenuItemBase & {
  choices: { value: T; label: string }[]
  serverDefault?: boolean
  read: (solver: TWebSocketSolverConfiguration) => T | undefined
  write: (value: T | undefined) => TSolverChange
}

function solverSelect<T extends string>(canvas: TInteractiveInkCanvas, select: TSolverSelect<T>): TMenuSelect {
  const { choices, serverDefault, read, write, ...base } = select
  const options = serverDefault
    ? [{ value: "", label: canvas.i18n.t("menu.action.math.serverDefault") }, ...choices]
    : choices
  return {
    ...base,
    type: "select",
    options,
    getValue: (canvas) => {
      const solver = canvas.configuration.recognition.math?.solver
      return (solver && read(solver)) ?? ""
    },
    setValue: (canvas, value) => changeSolver(canvas, write(choices.find((c) => c.value === value)?.value)),
  }
}

function fractionalDigitsRange(canvas: TInteractiveInkCanvas, id: string, debouncer: Debouncer): TMenuRange {
  return {
    type: "range",
    id,
    label: canvas.i18n.t("menu.action.math.decimals"),
    min: 0,
    max: 10,
    step: 1,
    unit: "",
    initValue: canvas.configuration.recognition.math?.solver?.["fractional-part-digits"],
    onChange: (value, canvas) => debouncer.schedule(() => changeSolver(canvas, { "fractional-part-digits": value })),
  }
}

function buildSolverItems(
  canvas: TInteractiveInkCanvas,
  id: string,
  debouncer: Debouncer
): Record<keyof TMathSolverItemsConfig, TSubMenuItems> {
  return {
    angleUnit: solverSelect(canvas, {
      id: `${id}-angle-unit`,
      label: canvas.i18n.t("menu.action.math.angleUnit"),
      choices: [
        { value: "deg", label: canvas.i18n.t("menu.action.math.degrees") },
        { value: "rad", label: canvas.i18n.t("menu.action.math.radians") },
      ],
      read: (solver) => solver["angle-unit"],
      write: (value) => ({ "angle-unit": value }),
    }),
    fractionalDigits: fractionalDigitsRange(canvas, `${id}-fractional-digits`, debouncer),
    decimalSeparator: solverSelect(canvas, {
      id: `${id}-decimal-separator`,
      label: canvas.i18n.t("menu.action.math.decimalSeparator"),
      choices: [
        { value: ".", label: canvas.i18n.t("menu.action.math.dot") },
        { value: ",", label: canvas.i18n.t("menu.action.math.comma") },
      ],
      read: (solver) => solver["decimal-separator"],
      write: (value) => ({ "decimal-separator": value }),
    }),
    roundingMode: solverSelect(canvas, {
      id: `${id}-rounding-mode`,
      label: canvas.i18n.t("menu.action.math.rounding"),
      choices: [
        { value: "half up", label: canvas.i18n.t("menu.action.math.halfUp") },
        { value: "truncate", label: canvas.i18n.t("menu.action.math.truncate") },
      ],
      read: (solver) => solver["rounding-mode"],
      write: (value) => ({ "rounding-mode": value }),
    }),
  }
}

function buildSolverSubMenu(
  canvas: TInteractiveInkCanvas,
  idPrefix: string,
  itemsConfig: TMathSolverItemsConfig | true | undefined,
  debouncer: Debouncer
): TMenuSubMenu {
  const id = `${idPrefix}-math-solver`
  const allItems = buildSolverItems(canvas, id, debouncer)
  const items = SOLVER_ITEM_KEYS.filter((key) => itemsConfig === true || itemsConfig?.[key] !== false).map(
    (key) => allItems[key]
  )
  return {
    type: "submenu",
    id,
    label: canvas.i18n.t("menu.action.math.solver"),
    menuTitle: canvas.i18n.t("menu.action.math.solver"),
    position: "right-top",
    items,
  }
}

/**
 * @group Menu
 * @remarks Menu action for Math visualization and interaction controls
 */
export class MathMenuAction extends SubMenuItem {
  #cancelPendingSolverChange: () => void

  constructor(canvas: TInteractiveInkCanvas, idPrefix = "ms-menu-action", itemsConfig?: TMathActionItemsConfig) {
    const enabled = (key: keyof TMathActionItemsConfig) => itemsConfig?.[key] !== false
    const solverDebouncer = new Debouncer(MATH_SOLVER_DEBOUNCE_MS)

    const config: TMenuSubMenu = {
      type: "submenu",
      id: `${idPrefix}-math`,
      label: canvas.i18n.t("menu.action.math"),
      menuTitle: canvas.i18n.t("menu.action.math"),
      position: "right-top",
      items: [],
    }

    if (itemsConfig?.solver !== false) {
      config.items.push(buildSolverSubMenu(canvas, idPrefix, itemsConfig?.solver, solverDebouncer))
    }

    if (enabled("autoCompute")) {
      config.items.push({
        type: "checkbox",
        id: `${idPrefix}-math-auto-compute`,
        label: canvas.i18n.t("menu.action.math.autoCompute"),
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getComputationConfig().autoCompute,
        setValue: async (canvas: TInteractiveInkCanvas, value: boolean) => {
          canvas.math.updateComputationConfig({
            autoCompute: value,
          })
          if (value) {
            await canvas.math.tryAutoSolve()
          }
        },
      })
    }

    if (enabled("autoCheck")) {
      config.items.push({
        type: "checkbox",
        id: `${idPrefix}-math-auto-check`,
        label: canvas.i18n.t("menu.action.math.autoCheck"),
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getVerificationConfig().autoCheck,
        setValue: async (canvas: TInteractiveInkCanvas, value: boolean) => {
          canvas.math.updateVerificationConfig({ autoCheck: value })
          if (value) {
            await canvas.math.tryAutoSolve()
          }
        },
      })
    }

    if (enabled("forceComputeAll")) {
      config.items.push({
        type: "button",
        id: `${idPrefix}-math-force-compute-all`,
        label: canvas.i18n.t("menu.action.math.forceComputeAll"),
        action: async (canvas: TInteractiveInkCanvas) => {
          await canvas.math.forceCompute()
        },
      })
    }

    if (enabled("clearCheckAll")) {
      config.items.push({
        type: "button",
        id: `${idPrefix}-math-clear-check-all`,
        label: canvas.i18n.t("menu.action.math.clearCheckAll"),
        action: (canvas: TInteractiveInkCanvas) => {
          canvas.math.clearCheck()
        },
      })
    }

    if (enabled("resultMode")) {
      config.items.push({
        type: "select",
        id: `${idPrefix}-math-result-mode`,
        label: canvas.i18n.t("menu.action.math.resultMode"),
        options: [
          { label: canvas.i18n.t("menu.action.math.drawResult"), value: "draw" },
          {
            label: canvas.i18n.t("menu.action.math.showResult"),
            value: "ghost",
          },
        ],
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getComputationConfig().resultMode,
        setValue: async (canvas: TInteractiveInkCanvas, value: string) => {
          const mode = value as TMathResultMode
          canvas.math.updateComputationConfig({
            resultMode: mode,
          })
          await canvas.math.clearAllSolverOutputs()

          if (mode === "draw") {
            await canvas.math.computeAllNumericalResults()
          }
        },
      })
    }

    if (enabled("resultColor")) {
      config.items.push({
        type: "select",
        id: `${idPrefix}-math-result-color`,
        label: canvas.i18n.t("menu.action.math.resultColor"),
        options: [
          { label: canvas.i18n.t("menu.action.math.green"), value: "#4caf50" },
          { label: canvas.i18n.t("menu.action.math.blue"), value: "#1976d2" },
          { label: canvas.i18n.t("menu.action.math.red"), value: "#e53935" },
          { label: canvas.i18n.t("menu.action.math.orange"), value: "#ff9800" },
          { label: canvas.i18n.t("menu.action.math.purple"), value: "#9c27b0" },
          { label: canvas.i18n.t("menu.action.math.black"), value: "#000000" },
        ],
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getComputationConfig().resultColor,
        setValue: async (canvas: TInteractiveInkCanvas, value: string) => {
          canvas.math.updateComputationConfig({
            resultColor: value,
          })
          await canvas.math.clearAllSolverOutputs()
          await canvas.math.computeAllNumericalResults()
        },
      })
    }

    if (enabled("showDependencies")) {
      config.items.push({
        type: "checkbox",
        id: `${idPrefix}-math-show-dependency-on-hover`,
        visible: isAutoVariableEnabled,
        label: canvas.i18n.t("menu.action.math.showDependencies"),
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getVariablesConfig().showDependencyOnHover,
        setValue: (canvas: TInteractiveInkCanvas, value: boolean) => {
          canvas.math.updateVariablesConfig({
            showDependencyOnHover: value,
          })
          if (!value) {
            canvas.math.clearVariableInteractions()
          }
        },
      })
    }

    if (enabled("highlightOnSelect")) {
      config.items.push({
        type: "checkbox",
        id: `${idPrefix}-math-highlight-on-select`,
        visible: isAutoVariableEnabled,
        label: canvas.i18n.t("menu.action.math.highlightOnSelect"),
        getValue: (canvas: TInteractiveInkCanvas) => canvas.math.getVariablesConfig().highlightOnSelect,
        setValue: (canvas: TInteractiveInkCanvas, value: boolean) => {
          canvas.math.updateVariablesConfig({
            highlightOnSelect: value,
          })
        },
      })
    }

    if (enabled("editVariables")) {
      config.items.push({
        type: "button",
        id: `${idPrefix}-math-variables`,
        label: canvas.i18n.t("menu.action.math.editVariables"),
        action: async (canvas: TInteractiveInkCanvas) => {
          const variableCanvas = new IIMathVariableCanvas(canvas)
          await variableCanvas.show()
        },
      })
    }

    if (enabled("capabilities")) {
      config.items.push({
        type: "button",
        id: `${idPrefix}-math-capabilities-overview`,
        label: canvas.i18n.t("menu.action.math.capabilities"),
        action: async (canvas: TInteractiveInkCanvas) => {
          const capabilitiesTable = new IIMathCapabilitiesTable(canvas)
          await capabilitiesTable.show()
        },
      })
    }

    super(config, canvas)
    this.#cancelPendingSolverChange = () => solverDebouncer.cancel()
  }

  destroy(): void {
    this.#cancelPendingSolverChange()
    super.destroy()
  }
}
