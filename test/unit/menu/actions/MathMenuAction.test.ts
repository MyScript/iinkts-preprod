import type { TMathActionItemsConfig } from "@/iink"
import { MATH_SOLVER_DEBOUNCE_MS, MathMenuAction } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"

describe("MathMenuAction.ts", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  test("does not build the removed select/delete result strokes buttons", () => {
    const canvas = createCanvasMock()
    const action = new MathMenuAction(asCanvas(canvas))
    const element = action.getElement()

    expect(element.querySelector("#ms-menu-action-math-select-result-strokes")).toBeNull()
    expect(element.querySelector("#ms-menu-action-math-delete-result-strokes")).toBeNull()
  })

  test("clicking Force Compute all clears then recomputes all math blocks", async () => {
    const canvas = createCanvasMock()
    canvas.math.forceCompute = jest.fn().mockResolvedValue(undefined)
    const action = new MathMenuAction(asCanvas(canvas))
    const element = action.getElement()
    document.body.appendChild(element)

    const button = element.querySelector("#ms-menu-action-math-force-compute-all") as HTMLButtonElement
    expect(button).toBeTruthy()
    expect(button.textContent).toBe("Force Compute all")

    button.dispatchEvent(new Event("pointerup", { bubbles: true }))
    await Promise.resolve()
    await Promise.resolve()

    expect(canvas.math.forceCompute).toHaveBeenCalledTimes(1)
    expect(canvas.math.forceCompute).toHaveBeenCalledWith()
  })

  test("does not build the Force Compute all button when disabled via config", () => {
    const canvas = createCanvasMock()
    const action = new MathMenuAction(asCanvas(canvas), "ms-menu-action", { forceComputeAll: false })
    const element = action.getElement()

    expect(element.querySelector("#ms-menu-action-math-force-compute-all")).toBeNull()
  })

  test("clicking Clear all checks removes every check badge", async () => {
    const canvas = createCanvasMock()
    canvas.math.clearCheck = jest.fn()
    const element = new MathMenuAction(asCanvas(canvas)).getElement()
    document.body.appendChild(element)

    const button = element.querySelector("#ms-menu-action-math-clear-check-all") as HTMLButtonElement
    expect(button.textContent).toBe("Clear all checks")

    button.dispatchEvent(new Event("pointerup", { bubbles: true }))
    await Promise.resolve()

    expect(canvas.math.clearCheck).toHaveBeenCalledWith()
  })

  test("does not build the Clear all checks button when disabled via config", () => {
    const canvas = createCanvasMock()
    const action = new MathMenuAction(asCanvas(canvas), "ms-menu-action", { clearCheckAll: false })

    expect(action.getElement().querySelector("#ms-menu-action-math-clear-check-all")).toBeNull()
  })

  describe("Auto-check", () => {
    const AUTO_CHECK_INPUT = "#ms-menu-action-math-auto-check-input"
    const buildAction = (itemsConfig?: TMathActionItemsConfig) => {
      const canvas = createCanvasMock()
      canvas.math.tryAutoSolve = jest.fn().mockResolvedValue(undefined)
      const action = new MathMenuAction(asCanvas(canvas), "ms-menu-action", itemsConfig)
      const element = action.getElement()
      document.body.appendChild(element)
      return { canvas, element }
    }
    const toggle = (element: HTMLElement, selector: string, checked: boolean) => {
      const checkbox = element.querySelector(selector) as HTMLInputElement
      checkbox.checked = checked
      checkbox.dispatchEvent(new Event("change"))
    }

    test("shows whether expressions are checked automatically", () => {
      const { element } = buildAction()

      expect((element.querySelector(AUTO_CHECK_INPUT) as HTMLInputElement).checked).toBe(false)
    })

    test("turning it on checks the expressions at once", async () => {
      const { canvas, element } = buildAction()

      toggle(element, AUTO_CHECK_INPUT, true)
      await Promise.resolve()

      expect(canvas.math.updateVerificationConfig).toHaveBeenCalledWith({ autoCheck: true })
      expect(canvas.math.tryAutoSolve).toHaveBeenCalledTimes(1)
    })

    test("turning it off checks nothing", async () => {
      const { canvas, element } = buildAction()

      toggle(element, AUTO_CHECK_INPUT, false)
      await Promise.resolve()

      expect(canvas.math.updateVerificationConfig).toHaveBeenCalledWith({ autoCheck: false })
      expect(canvas.math.tryAutoSolve).not.toHaveBeenCalled()
    })

    test("is not built when disabled via config", () => {
      const { element } = buildAction({ autoCheck: false })

      expect(element.querySelector(AUTO_CHECK_INPUT)).toBeNull()
    })

    test("turning auto-compute on solves at once", async () => {
      const { canvas, element } = buildAction()

      toggle(element, "#ms-menu-action-math-auto-compute-input", true)
      await Promise.resolve()

      expect(canvas.math.tryAutoSolve).toHaveBeenCalledTimes(1)
    })
  })

  describe("Solver", () => {
    const SOLVER_ITEM_IDS = [
      "#ms-menu-action-math-solver-angle-unit",
      "#ms-menu-action-math-solver-fractional-digits-wrapper",
      "#ms-menu-action-math-solver-decimal-separator",
      "#ms-menu-action-math-solver-rounding-mode",
    ]
    const buildAction = (itemsConfig?: TMathActionItemsConfig) => {
      const canvas = createCanvasMock()
      const action = new MathMenuAction(asCanvas(canvas), "ms-menu-action", itemsConfig)
      const element = action.getElement()
      document.body.appendChild(element)
      return { canvas, action, element }
    }
    const pick = (element: HTMLElement, id: string, value: string) => {
      const select = element.querySelector(`${id}-input`) as HTMLSelectElement
      select.value = value
      select.dispatchEvent(new Event("change", { bubbles: true }))
    }
    const slide = (element: HTMLElement, value: number) => {
      const input = element.querySelector("#ms-menu-action-math-solver-fractional-digits-input") as HTMLInputElement
      input.value = String(value)
      input.dispatchEvent(new Event("input", { bubbles: true }))
    }

    test("builds every solver setting by default", () => {
      const { element } = buildAction()

      expect(element.querySelector("#ms-menu-action-math-solver")).toBeTruthy()
      SOLVER_ITEM_IDS.forEach((id) => expect(element.querySelector(id)).toBeTruthy())
    })

    test("does not build the Solver submenu when disabled via config", () => {
      const { element } = buildAction({ solver: false })

      expect(element.querySelector("#ms-menu-action-math-solver")).toBeNull()
    })

    test("does not build a solver setting disabled via config", () => {
      const { element } = buildAction({ solver: { angleUnit: false } })

      expect(element.querySelector("#ms-menu-action-math-solver-angle-unit")).toBeNull()
      expect(element.querySelector("#ms-menu-action-math-solver-rounding-mode")).toBeTruthy()
    })

    test("shows the current angle unit", () => {
      const { element } = buildAction()

      const select = element.querySelector("#ms-menu-action-math-solver-angle-unit-input") as HTMLSelectElement
      expect(select.value).toEqual("rad")
    })

    test("sends a picked angle unit to the recognition configuration", () => {
      const { canvas, element } = buildAction()

      pick(element, "#ms-menu-action-math-solver-angle-unit", "deg")

      expect(canvas.updateRecognitionConfiguration).toHaveBeenCalledWith({ math: { solver: { "angle-unit": "deg" } } })
    })

    describe("fractional digits", () => {
      beforeEach(() => jest.useFakeTimers())
      afterEach(() => jest.useRealTimers())

      test("sends only the last value of a slide once it settles", () => {
        const { canvas, element } = buildAction()

        slide(element, 4)
        slide(element, 5)
        slide(element, 6)
        expect(canvas.updateRecognitionConfiguration).not.toHaveBeenCalled()
        jest.advanceTimersByTime(MATH_SOLVER_DEBOUNCE_MS)

        expect(canvas.updateRecognitionConfiguration).toHaveBeenCalledTimes(1)
        expect(canvas.updateRecognitionConfiguration).toHaveBeenCalledWith({
          math: { solver: { "fractional-part-digits": 6 } },
        })
      })

      test("drops a pending value when the menu is destroyed", () => {
        const { canvas, action, element } = buildAction()

        slide(element, 4)
        action.destroy()
        jest.advanceTimersByTime(MATH_SOLVER_DEBOUNCE_MS)

        expect(canvas.updateRecognitionConfiguration).not.toHaveBeenCalled()
      })
    })
  })
})
