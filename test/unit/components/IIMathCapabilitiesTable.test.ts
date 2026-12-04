import { type IIJiixQueryManager, IIMathCapabilitiesTable } from "@/iink"

import { asCanvas, createCanvasMock } from "../__mocks__/createCanvasMock"

describe("IIMathCapabilitiesTable.ts", () => {
  let canvas: ReturnType<typeof createCanvasMock>

  beforeEach(() => {
    canvas = createCanvasMock({
      jiix: {
        getBlockLabel: jest.fn().mockImplementation((id: string) => {
          if (id === "block-1") {
            return "f(x) = x + 1"
          }
          if (id === "block-2") {
            return "2 + 3"
          }
          if (id === "block-3") {
            return "x = 5"
          }
          if (id === "block-4") {
            return "f(x)"
          }
          return "Unknown"
        }),
      } as unknown as IIJiixQueryManager,
    })

    // Mock capabilities lookup (delegated to canvas.math.getBlockCapabilities)
    canvas.math.getBlockCapabilities = jest.fn().mockResolvedValue({
      canEditVariables: true,
      canCompute: true,
      canEvaluate: true,
      hasDrawSolverOutputs: false,
    })
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  test("should instantiate with canvas", () => {
    const table = new IIMathCapabilitiesTable(asCanvas(canvas))
    expect(table).toBeDefined()
  })

  describe("fetchSymbolCapabilities()", () => {
    test("should fetch all capabilities for a symbol", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = "block-1"

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      expect(capabilities).toBeDefined()
      expect(capabilities.jiixBlockId).toBe(jiixBlockId)
      expect(capabilities.canCheckDiagnostic).toBe(true)
      expect(capabilities.canEditVariables).toBe(true)
      expect(capabilities.canCompute).toBe(true)
      expect(capabilities.canEvaluate).toBe(true)

      expect(canvas.math.getBlockCapabilities).toHaveBeenCalledWith("block-1")
    })

    test("should handle symbol without id", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = ""

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      expect(capabilities.canCheckDiagnostic).toBe(false)
      expect(capabilities.canEditVariables).toBe(false)
      expect(capabilities.canCompute).toBe(false)
      expect(capabilities.canEvaluate).toBe(false)
    })

    test("should handle errors gracefully", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = "block-1"

      canvas.math.getBlockCapabilities = jest.fn().mockRejectedValue(new Error("API error"))

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      // All capabilities should be false when errors occur
      expect(capabilities.canCheckDiagnostic).toBe(false)
      expect(capabilities.canEditVariables).toBe(false)
      expect(capabilities.canCompute).toBe(false)
      expect(capabilities.canEvaluate).toBe(false)
    })

    test("should tell whether the expression can be checked", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      canvas.math.getBlockCapabilities = jest.fn().mockResolvedValue({
        canEditVariables: false,
        canCompute: false,
        canEvaluate: false,
        canCheckExpression: true,
        hasDrawSolverOutputs: false,
      })

      const capabilities = await table["fetchSymbolCapabilities"]("block-2")

      expect(capabilities.canCheckExpression).toBe(true)
    })

    test("should detect when no variables available", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = "block-2"

      canvas.math.getBlockCapabilities = jest.fn().mockResolvedValue({
        canEditVariables: false,
        canCompute: true,
        canEvaluate: true,
        hasDrawSolverOutputs: false,
      })

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      expect(capabilities.canEditVariables).toBe(false)
    })

    test("should detect when no evaluables available", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = "block-3"

      canvas.math.getBlockCapabilities = jest.fn().mockResolvedValue({
        canEditVariables: true,
        canCompute: true,
        canEvaluate: false,
        hasDrawSolverOutputs: false,
      })

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      expect(capabilities.canEvaluate).toBe(false)
    })

    test("should detect when numerical-computation not available", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const jiixBlockId = "block-4"

      canvas.math.getBlockCapabilities = jest.fn().mockResolvedValue({
        canEditVariables: true,
        canCompute: false,
        canEvaluate: true,
        hasDrawSolverOutputs: false,
      })

      const capabilities = await table["fetchSymbolCapabilities"](jiixBlockId)

      expect(capabilities.canCompute).toBe(false)
    })
  })

  describe("createTable()", () => {
    test("should create table with capabilities data", () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const capabilities = [
        {
          jiixBlockId: "block-1",
          canCheckDiagnostic: true,
          canEditVariables: true,
          canCompute: true,
          canEvaluate: true,
          canCheckExpression: false,
        },
      ]

      const tableElement = table["createTable"](capabilities)

      expect(tableElement).toBeDefined()
    })

    test("should create table with multiple capabilities", () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const capabilities = [
        {
          jiixBlockId: "block-1",
          canCheckDiagnostic: true,
          canEditVariables: true,
          canCompute: true,
          canEvaluate: true,
          canCheckExpression: false,
        },
        {
          jiixBlockId: "block-2",
          canCheckDiagnostic: true,
          canEditVariables: false,
          canCompute: true,
          canEvaluate: false,
          canCheckExpression: false,
        },
      ]

      const tableElement = table["createTable"](capabilities)

      expect(tableElement).toBeDefined()
    })

    test("should store capabilities for later use", () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      const capabilities = [
        {
          jiixBlockId: "block-1",
          canCheckDiagnostic: true,
          canEditVariables: true,
          canCompute: true,
          canEvaluate: true,
          canCheckExpression: false,
        },
      ]

      table["createTable"](capabilities)

      expect(table["capabilities"]).toEqual(capabilities)
    })
  })

  describe("executeCheckExpression()", () => {
    test("checks the selected rows whose expression can be checked", async () => {
      const table = new IIMathCapabilitiesTable(asCanvas(canvas))
      canvas.math.checkExpression = jest.fn().mockResolvedValue("IS_TRUE")
      const capability = (jiixBlockId: string, canCheckExpression: boolean) => ({
        jiixBlockId,
        canCheckDiagnostic: true,
        canEditVariables: false,
        canCompute: false,
        canEvaluate: false,
        canCheckExpression,
      })
      table["createTable"]([capability("block-1", true), capability("block-2", false), capability("block-3", true)])
      table["table"] = { getSelectedRows: () => [0, 1] } as unknown as (typeof table)["table"]

      await table["executeCheckExpression"]()

      expect(canvas.math.checkExpression).toHaveBeenCalledWith("block-1")
      expect(canvas.math.checkExpression).toHaveBeenCalledTimes(1)
    })
  })
})
