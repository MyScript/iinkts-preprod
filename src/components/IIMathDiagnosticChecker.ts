import type { TInteractiveInkCanvas } from "@/canvas"
import { ClientError, getMathDiagnosticMessage, MathSolverError, type TMathDiagnosticTask } from "@/client"
import { DOMFactory } from "@/dom"
import { LoggerCategory, LoggerManager } from "@/logger"
import { Modal } from "@/ui"

/**
 * @group Components
 */
export type TSymbolDiagnostic = {
  jiixBlockId: string
  computeDiagnostic: string
  evaluationDiagnostic: string
  verificationDiagnostic: string
  /** Tasks the server answered with an error instead of a diagnostic; their diagnostic is then empty */
  failures: Partial<Record<TMathDiagnosticTask, TMathDiagnosticFailure>>
}

/**
 * @group Components
 * @summary Error the server answered a diagnostic request with
 */
export type TMathDiagnosticFailure = {
  code: string
  message: string
}

type TDiagnosticField = "computeDiagnostic" | "evaluationDiagnostic" | "verificationDiagnostic"

const DIAGNOSED_TASKS: { task: TMathDiagnosticTask; field: TDiagnosticField; label: string; icon: string }[] = [
  { task: "numerical-computation", field: "computeDiagnostic", label: "math.diagnostic.compute", icon: "🔢" },
  { task: "evaluation", field: "evaluationDiagnostic", label: "math.diagnostic.evaluate", icon: "📊" },
  { task: "verification", field: "verificationDiagnostic", label: "math.diagnostic.verify", icon: "✅" },
]

/**
 * @group Components
 * @remarks Component for checking and displaying diagnostics for multiple math symbols
 */
export class IIMathDiagnosticChecker {
  private canvas: TInteractiveInkCanvas
  private jiixBlockIds: string[]
  private modal?: Modal
  private logger = LoggerManager.getLogger(LoggerCategory.MATH)

  constructor(canvas: TInteractiveInkCanvas, jiixBlockIds: string[]) {
    this.canvas = canvas
    this.jiixBlockIds = [...new Set(jiixBlockIds)]
  }

  /**
   * Show the diagnostic checker modal
   */
  async show(): Promise<void> {
    // Fetch diagnostics for all symbols
    const diagnostics: TSymbolDiagnostic[] = []

    for (const jiixBlockId of this.jiixBlockIds) {
      if (!jiixBlockId) {
        this.logger.warn(`Invalid jiixBlockId`)
        continue
      }

      diagnostics.push(await this.diagnose(jiixBlockId))
    }

    if (diagnostics.length === 0) {
      this.logger.warn("No diagnostics could be retrieved for the selected symbols")
      return
    }

    // Create modal content
    const container = this.createModalContent(diagnostics)

    // Create modal
    this.modal = new Modal({
      title: this.canvas.i18n.t(diagnostics.length > 1 ? "math.diagnostic.titlePlural" : "math.diagnostic.title", {
        count: diagnostics.length,
      }),
      fields: [],
      customContent: container,
      container: this.canvas.layers.ui.root,
      i18n: this.canvas.i18n,
    })

    this.modal.open()
  }

  /**
   * Ask the client, not canvas.math: a task the server fails is shown here, reporting it as well would
   * raise an error notification on every opening against a server without that task
   */
  private async diagnose(jiixBlockId: string): Promise<TSymbolDiagnostic> {
    const diagnostic: TSymbolDiagnostic = {
      jiixBlockId,
      computeDiagnostic: "",
      evaluationDiagnostic: "",
      verificationDiagnostic: "",
      failures: {},
    }
    await Promise.all(
      DIAGNOSED_TASKS.map(async ({ task, field }) => {
        try {
          diagnostic[field] = await this.canvas.client.getDiagnostic(jiixBlockId, task)
        } catch (error) {
          this.logger.error("diagnose", { jiixBlockId, task, error })
          diagnostic.failures[task] = {
            code: error instanceof MathSolverError ? (error.code ?? "") : "",
            message: this.failureMessage(error as Error),
          }
        }
      })
    )
    return diagnostic
  }

  /** The message of a failed task, in the canvas language when the library knows the cause */
  private failureMessage(error: Error): string {
    if (error.message === ClientError.SYMBOLIC_SOLVER_NOT_LICENSED) {
      return this.canvas.i18n.t("math.diagnostic.symbolicSolverNotLicensed")
    }
    return error.message
  }

  /**
   * Create the modal content with diagnostics
   */
  private createModalContent(diagnostics: TSymbolDiagnostic[]): HTMLDivElement {
    const container = DOMFactory.div({
      className: "ms-diagnostic-content",
    })

    // Create a section for each symbol
    diagnostics.forEach((diagnostic) => {
      const symbolSection = this.createSymbolDiagnosticSection(diagnostic)
      container.appendChild(symbolSection)
    })

    return container
  }

  /**
   * Create a diagnostic section for a single symbol
   */
  private createSymbolDiagnosticSection(diagnostic: TSymbolDiagnostic): HTMLDivElement {
    const section = DOMFactory.div({
      className: "ms-diagnostic-section",
    })

    // Expression header
    const label = this.canvas.jiix.getBlockLabel(diagnostic.jiixBlockId) || this.canvas.i18n.t("common.notAvailable")
    const expressionDiv = DOMFactory.div({
      className: "ms-diagnostic-expression",
      html: `<strong>Expression:</strong> ${label}`,
    })
    section.appendChild(expressionDiv)

    // Severity colors configuration
    const severityColors = {
      success: {
        bg: "color-mix(in srgb, var(--ms-ink-success) 15%, transparent)",
        color: "var(--ms-ink-success)",
        icon: "✓",
      },
      warning: {
        bg: "color-mix(in srgb, var(--ms-ink-warning) 15%, transparent)",
        color: "var(--ms-ink-warning)",
        icon: "⚠",
      },
      error: {
        bg: "color-mix(in srgb, var(--ms-ink-error)   15%, transparent)",
        color: "var(--ms-ink-error)",
        icon: "✗",
      },
      info: {
        bg: "color-mix(in srgb, var(--ms-ink-info)    15%, transparent)",
        color: "var(--ms-ink-info)",
        icon: "ℹ",
      },
    }

    DIAGNOSED_TASKS.forEach(({ task, field, label, icon }) => {
      const failure = diagnostic.failures[task]
      const info = failure
        ? {
            title: this.canvas.i18n.t("math.diagnostic.failed.title"),
            message: failure.message,
            severity: "error" as const,
          }
        : getMathDiagnosticMessage(diagnostic[field], this.canvas.i18n)
      const code = failure?.code ?? diagnostic[field]
      section.appendChild(
        this.createDiagnosticSubSection(`${icon} ${this.canvas.i18n.t(label)}`, code, info, severityColors)
      )
    })

    return section
  }

  /**
   * Create a diagnostic sub-section
   */
  private createDiagnosticSubSection(
    taskName: string,
    diagnosticCode: string,
    diagnosticInfo: {
      title: string
      message: string
      severity: "success" | "warning" | "error" | "info"
    },
    severityColors: {
      [key: string]: {
        bg: string
        color: string
        icon: string
      }
    }
  ): HTMLDivElement {
    const subSection = DOMFactory.div({
      className: "ms-diagnostic-subsection",
    })

    // Task title
    const taskTitle = DOMFactory.div({
      className: "ms-diagnostic-task-title",
      text: taskName,
    })
    subSection.appendChild(taskTitle)

    // Diagnostic code
    const codeDiv = DOMFactory.div({
      className: "ms-diagnostic-code",
      html: `<strong>Code:</strong> ${diagnosticCode}`,
    })
    subSection.appendChild(codeDiv)

    // Status indicator
    const colors = severityColors[diagnosticInfo.severity]
    const statusDiv = DOMFactory.div({
      className: "ms-diagnostic-status",
      style: `background: ${colors.bg}; color: ${colors.color};`,
      html: `${colors.icon} ${diagnosticInfo.title}`,
    })
    subSection.appendChild(statusDiv)

    // Message
    const messageDiv = DOMFactory.div({
      className: "ms-diagnostic-message",
      text: diagnosticInfo.message,
    })
    subSection.appendChild(messageDiv)

    return subSection
  }

  /**
   * Close the diagnostic checker
   */
  close(): void {
    if (this.modal) {
      this.modal.destroy()
      this.modal = undefined
    }
  }
}
