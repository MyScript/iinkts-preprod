import { MathContextMenu } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"
import { LeftClickEventMock } from "../../__mocks__/EventMock"

function clickButton(button: HTMLButtonElement) {
  button.dispatchEvent(new LeftClickEventMock("pointerup", { pointerType: "pen", clientX: 0, clientY: 0, pressure: 1 }))
}

describe("MathContextMenu.ts", () => {
  let canvas: ReturnType<typeof createCanvasMock>
  let mathMenu: MathContextMenu

  beforeEach(() => {
    canvas = createCanvasMock()
    mathMenu = new MathContextMenu(asCanvas(canvas))
    document.body.innerHTML = ""
  })

  afterEach(() => {
    jest.clearAllMocks()
    document.body.innerHTML = ""
  })

  describe("constructor", () => {
    test("should create MathContextMenu with default prefix", () => {
      expect(mathMenu).toBeDefined()
      expect(mathMenu.id).toBe("ms-menu-context-math")
      expect(mathMenu.idEditVariables).toBe("ms-menu-context-math-variables")
      expect(mathMenu.idNumericalComputation).toBe("ms-menu-context-math-numerical-computation")
      expect(mathMenu.idEvaluate).toBe("ms-menu-context-math-evaluate")
      expect(mathMenu.idForceCompute).toBe("ms-menu-context-math-force-compute")
    })

    test("should create with custom id prefix", () => {
      const customMenu = new MathContextMenu(asCanvas(canvas), "custom-prefix")
      expect(customMenu.id).toBe("custom-prefix-math")
      expect(customMenu.idEditVariables).toBe("custom-prefix-math-variables")
      expect(customMenu.idNumericalComputation).toBe("custom-prefix-math-numerical-computation")
      expect(customMenu.idEvaluate).toBe("custom-prefix-math-evaluate")
      expect(customMenu.idForceCompute).toBe("custom-prefix-math-force-compute")
    })

    test("should have unique IDs for all actions", () => {
      const ids = [
        mathMenu.id,
        mathMenu.idEditVariables,
        mathMenu.idNumericalComputation,
        mathMenu.idEvaluate,
        mathMenu.idForceCompute,
      ]
      const uniqueIds = new Set(ids)
      expect(uniqueIds.size).toBe(ids.length)
    })
  })

  describe("getElement()", () => {
    test("should return HTMLElement", () => {
      const element = mathMenu.getElement()
      expect(element).toBeDefined()
      expect(element).toBeInstanceOf(HTMLElement)
    })

    test("should have submenu structure", () => {
      const element = mathMenu.getElement()
      expect(element.classList.contains("sub-menu")).toBe(true)
    })

    test("should have trigger button", () => {
      const element = mathMenu.getElement()
      document.body.appendChild(element)

      const trigger = element.querySelector("button")
      expect(trigger).toBeTruthy()
    })

    test("should have menu label", () => {
      const element = mathMenu.getElement()
      document.body.appendChild(element)

      const trigger = element.querySelector("button")
      expect(trigger?.textContent).toContain("Math")
    })
  })

  describe("setMenuVisibility()", () => {
    beforeEach(() => {
      const element = mathMenu.getElement()
      document.body.appendChild(element)
    })

    test("should show menu when at least one action is available", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: true,
        canCompute: false,
        canEvaluate: false,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).not.toBe("none")
    })

    test("should hide menu when show parameter is false", () => {
      mathMenu.setMenuVisibility(false, {
        canEditVariables: true,
        canCompute: true,
        canEvaluate: true,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).toBe("none")
    })

    test("should show menu when all actions are available", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: true,
        canCompute: true,
        canEvaluate: true,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).not.toBe("none")
    })

    test("should show menu with partial availability", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: true,
        canCompute: false,
        canEvaluate: true,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).not.toBe("none")
    })

    test("should show menu when only compute is available", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: false,
        canCompute: true,
        canEvaluate: false,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).not.toBe("none")
    })

    test("should show menu when only evaluate is available", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: false,
        canCompute: false,
        canEvaluate: true,
      })

      const menuElement = mathMenu.getElement()
      expect(menuElement.style.display).not.toBe("none")
    })
  })

  describe("canvas math methods", () => {
    test("should have math.getVariables method available", () => {
      expect(canvas.math.getVariables).toBeDefined()
      expect(typeof canvas.math.getVariables).toBe("function")
    })

    test("should have math.setListVariableValue method available", () => {
      expect(canvas.math.setListVariableValue).toBeDefined()
      expect(typeof canvas.math.setListVariableValue).toBe("function")
    })

    test("should have math.computeNumericalResult method available", () => {
      expect(canvas.math.computeNumericalResult).toBeDefined()
      expect(typeof canvas.math.computeNumericalResult).toBe("function")
    })

    test("should have math.getEvaluables method available", () => {
      expect(canvas.math.getEvaluables).toBeDefined()
      expect(typeof canvas.math.getEvaluables).toBe("function")
    })

    test("should have math.evaluateFunction method available", () => {
      expect(canvas.math.evaluateFunction).toBeDefined()
      expect(typeof canvas.math.evaluateFunction).toBe("function")
    })

    test("math.getVariables returns a promise", async () => {
      canvas.math.getVariables = jest.fn().mockResolvedValue([])
      const result = await canvas.math.getVariables("test-id")
      expect(result).toEqual([])
      expect(canvas.math.getVariables).toHaveBeenCalledWith("test-id")
    })

    test("getEvaluables returns evaluable functions", async () => {
      const evaluables = [
        { inputName: "x", outputName: "f" },
        { inputName: "t", outputName: "g" },
      ]
      canvas.math.getEvaluables = jest.fn().mockResolvedValue(evaluables)
      const result = await canvas.math.getEvaluables("test-id")
      expect(result).toEqual(evaluables)
      expect(canvas.math.getEvaluables).toHaveBeenCalledWith("test-id")
    })
  })

  describe("check expression action", () => {
    const button = () => mathMenu.getElement().querySelector(`#${mathMenu.idCheckExpression}`) as HTMLButtonElement

    beforeEach(() => {
      document.body.appendChild(mathMenu.getElement())
      canvas.math.checkExpression = jest.fn().mockResolvedValue("IS_TRUE")
    })

    test("has its own id", () => {
      expect(mathMenu.idCheckExpression).toBe("ms-menu-context-math-check-expression")
    })

    test("checks every selected Math block", async () => {
      canvas.jiix.getBlocksForSymbols = jest.fn().mockReturnValue([
        { id: "block-1", type: "Math", expressions: [] },
        { id: "block-2", type: "Text" },
        { id: "block-3", type: "Math", expressions: [] },
      ])

      clickButton(button())
      await Promise.resolve()

      expect(canvas.math.checkExpression).toHaveBeenCalledWith("block-1")
      expect(canvas.math.checkExpression).toHaveBeenCalledWith("block-3")
      expect(canvas.math.checkExpression).toHaveBeenCalledTimes(2)
    })

    test("is shown only when the server can check every selected block", () => {
      mathMenu.setMenuVisibility(true, {
        canEditVariables: false,
        canCompute: false,
        canEvaluate: false,
        canCheckExpression: true,
      })
      expect(button().style.display).toBe("inline-block")

      mathMenu.setMenuVisibility(true, { canEditVariables: false, canCompute: false, canEvaluate: false })
      expect(button().style.display).toBe("none")
    })

    test("is not built when disabled via config", () => {
      const menu = new MathContextMenu(asCanvas(canvas), "ms-menu-context", { checkExpression: false })

      expect(menu.getElement().querySelector(`#${menu.idCheckExpression}`)).toBeNull()
    })
  })

  describe("visibility survives an update of the items", () => {
    const none = { canEditVariables: false, canCompute: false, canEvaluate: false }
    const display = (id: string) => (mathMenu.getElement().querySelector(`#${id}`) as HTMLButtonElement).style.display

    beforeEach(() => {
      document.body.appendChild(mathMenu.getElement())
    })

    // Opening the submenu updates its items, and a button's own update showed it again
    test("keeps the buttons the server does not allow hidden once the items update", () => {
      mathMenu.setMenuVisibility(true, none)
      mathMenu.update()

      expect(display(mathMenu.idNumericalComputation)).toBe("none")
      expect(display(mathMenu.idEditVariables)).toBe("none")
      expect(display(mathMenu.idEvaluate)).toBe("none")
      expect(display(mathMenu.idForceCompute)).toBe("none")
      expect(display(mathMenu.idCheckExpression)).toBe("none")
      expect(display(mathMenu.idClearCheck)).toBe("none")
      expect(display(mathMenu.idCheckDiagnostic)).toBe("inline-block")
    })

    test("keeps the allowed buttons shown once the items update", () => {
      mathMenu.setMenuVisibility(true, { ...none, canCompute: true })
      mathMenu.update()

      expect(display(mathMenu.idNumericalComputation)).toBe("inline-block")
      expect(display(mathMenu.idEvaluate)).toBe("none")
    })
  })

  describe("clear check action", () => {
    const button = () => mathMenu.getElement().querySelector(`#${mathMenu.idClearCheck}`) as HTMLButtonElement

    beforeEach(() => {
      document.body.appendChild(mathMenu.getElement())
      canvas.math.clearCheck = jest.fn()
    })

    test("has its own id", () => {
      expect(mathMenu.idClearCheck).toBe("ms-menu-context-math-clear-check")
    })

    test("clears the check of every selected Math block", () => {
      canvas.jiix.getBlocksForSymbols = jest.fn().mockReturnValue([
        { id: "block-1", type: "Math", expressions: [] },
        { id: "block-2", type: "Text" },
        { id: "block-3", type: "Math", expressions: [] },
      ])

      clickButton(button())

      expect(canvas.math.clearCheck).toHaveBeenCalledWith(["block-1", "block-3"])
    })

    test("is shown only when every selected block has a badge", () => {
      const none = { canEditVariables: false, canCompute: false, canEvaluate: false }
      mathMenu.setMenuVisibility(true, { ...none, hasCheckBadge: true })
      expect(button().style.display).toBe("inline-block")

      mathMenu.setMenuVisibility(true, none)
      expect(button().style.display).toBe("none")
    })

    test("is not built when disabled via config", () => {
      const menu = new MathContextMenu(asCanvas(canvas), "ms-menu-context", { clearCheck: false })

      expect(menu.getElement().querySelector(`#${menu.idClearCheck}`)).toBeNull()
    })
  })

  describe("force compute action - multi-block aggregation", () => {
    test("force compute recomputes every selected Math block", async () => {
      canvas.jiix.getBlocksForSymbols = jest.fn().mockReturnValue([
        { id: "block-1", type: "Math", expressions: [] },
        { id: "block-2", type: "Math", expressions: [] },
      ])
      canvas.math.forceCompute = jest.fn().mockResolvedValue(undefined)
      const element = mathMenu.getElement()
      document.body.appendChild(element)

      const button = element.querySelector(`#${mathMenu.idForceCompute}`) as HTMLButtonElement
      clickButton(button)
      await Promise.resolve()
      await Promise.resolve()

      expect(canvas.math.forceCompute).toHaveBeenCalledWith(["block-1", "block-2"])
      expect(canvas.math.forceCompute).toHaveBeenCalledTimes(1)
    })

    test("force compute does nothing when no Math block is selected", async () => {
      canvas.jiix.getBlocksForSymbols = jest.fn().mockReturnValue([])
      canvas.math.forceCompute = jest.fn().mockResolvedValue(undefined)
      const element = mathMenu.getElement()
      document.body.appendChild(element)

      const button = element.querySelector(`#${mathMenu.idForceCompute}`) as HTMLButtonElement
      clickButton(button)
      await Promise.resolve()

      expect(canvas.math.forceCompute).not.toHaveBeenCalled()
    })
  })

  describe("menu properties", () => {
    test("should have correct menu id structure", () => {
      expect(mathMenu.id).toContain("math")
      expect(mathMenu.idEditVariables).toContain("variables")
      expect(mathMenu.idNumericalComputation).toContain("numerical-computation")
      expect(mathMenu.idEvaluate).toContain("evaluate")
      expect(mathMenu.idForceCompute).toContain("force-compute")
    })

    test("should use default prefix when not specified", () => {
      expect(mathMenu.id).toContain("ms-menu-context")
    })

    test("should not use default prefix with custom prefix", () => {
      const customMenu = new MathContextMenu(asCanvas(canvas), "test")
      expect(customMenu.id).toBe("test-math")
      expect(customMenu.id).not.toContain("ms-menu-context")
    })

    test("all IDs should be strings", () => {
      expect(typeof mathMenu.id).toBe("string")
      expect(typeof mathMenu.idEditVariables).toBe("string")
      expect(typeof mathMenu.idNumericalComputation).toBe("string")
      expect(typeof mathMenu.idEvaluate).toBe("string")
      expect(typeof mathMenu.idForceCompute).toBe("string")
    })
  })
})
