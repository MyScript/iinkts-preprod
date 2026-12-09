import {
  IIMathCapabilitiesSubManager,
  IIMathComputationSubManager,
  IIMathFunctionEvaluationSubManager,
  IIMathVariableSubManager,
  IIMathVerificationSubManager,
} from "@/iink"

import { asCanvas, createCanvasMock } from "../../../__mocks__/createCanvasMock"

describe("IIMathCapabilitiesSubManager.ts", () => {
  function buildManager() {
    const canvas = createCanvasMock()
    const realCanvas = asCanvas(canvas)
    const variables = new IIMathVariableSubManager(realCanvas)
    const computation = new IIMathComputationSubManager(realCanvas)
    const evaluation = new IIMathFunctionEvaluationSubManager(realCanvas)
    const verification = new IIMathVerificationSubManager(realCanvas)
    const manager = new IIMathCapabilitiesSubManager(realCanvas, variables, computation, evaluation, verification)
    return { canvas, manager, variables, computation, evaluation, verification }
  }

  describe("getBlockCapabilities", () => {
    test("aggregates canEditVariables/canCompute/canEvaluate/hasDrawSolverOutputs from the block's actions/variables/evaluables", async () => {
      const { canvas, manager } = buildManager()
      canvas.client.getAvailableActions = jest.fn().mockResolvedValue(["numerical-computation"])
      canvas.client.getVariables = jest.fn().mockResolvedValue([{ name: "x", value: 1 }])
      canvas.client.getEvaluables = jest.fn().mockResolvedValue([{ inputName: "x", outputName: "f" }])

      const capabilities = await manager.getBlockCapabilities("block-1")

      expect(capabilities).toEqual({
        canEditVariables: true,
        canCompute: true,
        canEvaluate: true,
        canCheckExpression: false,
        hasDrawSolverOutputs: false,
        hasCheckBadge: false,
      })
    })

    test("can check the expression of a block the server offers verification for", async () => {
      const { canvas, manager } = buildManager()
      canvas.client.getAvailableActions = jest.fn().mockResolvedValue(["verification"])
      canvas.client.getVariables = jest.fn().mockResolvedValue([])
      canvas.client.getEvaluables = jest.fn().mockResolvedValue([])

      const capabilities = await manager.getBlockCapabilities("block-1")

      expect(capabilities.canCheckExpression).toBe(true)
      expect(capabilities.canCompute).toBe(false)
    })

    test("caches variables: a second call for the same block does not re-fetch them", async () => {
      const { canvas, manager, variables } = buildManager()
      canvas.client.getAvailableActions = jest.fn().mockResolvedValue(["numerical-computation"])
      canvas.client.getVariables = jest.fn().mockResolvedValue([{ name: "x", value: 1 }])
      canvas.client.getEvaluables = jest.fn().mockResolvedValue([{ inputName: "x", outputName: "f" }])
      const getVariables = jest.spyOn(variables, "getVariables")

      await manager.getBlockCapabilities("block-1")
      await manager.getBlockCapabilities("block-1")

      expect(getVariables).toHaveBeenCalledTimes(1)
    })

    test("asks the server for the available actions and evaluables on every call: the block's ink may have changed", async () => {
      const { canvas, manager } = buildManager()
      canvas.client.getAvailableActions = jest
        .fn()
        .mockResolvedValueOnce(["numerical-computation"])
        .mockResolvedValue([])
      canvas.client.getVariables = jest.fn().mockResolvedValue([])
      canvas.client.getEvaluables = jest
        .fn()
        .mockResolvedValueOnce([{ inputName: "x", outputName: "f" }])
        .mockResolvedValue([])

      await manager.getBlockCapabilities("block-1")
      const capabilities = await manager.getBlockCapabilities("block-1")
      expect(canvas.client.getEvaluables).toHaveBeenCalledTimes(2)
      expect(capabilities.canEvaluate).toBe(false)

      expect(canvas.client.getAvailableActions).toHaveBeenCalledTimes(2)
      expect(capabilities.canCompute).toBe(false)
    })
  })

  describe("invalidateCache", () => {
    test("clears the cache for one block only, leaving other blocks cached", async () => {
      const { canvas, manager, variables } = buildManager()
      const getVariables = jest.spyOn(variables, "getVariables")
      canvas.client.getAvailableActions = jest.fn().mockResolvedValue([])
      canvas.client.getVariables = jest.fn().mockResolvedValue([])
      canvas.client.getEvaluables = jest.fn().mockResolvedValue([])

      await manager.getBlockCapabilities("block-1")
      await manager.getBlockCapabilities("block-2")
      manager.invalidateCache("block-1")

      await manager.getBlockCapabilities("block-1")
      await manager.getBlockCapabilities("block-2")

      expect(getVariables).toHaveBeenCalledTimes(3)
    })

    test("clears the whole cache when called with an empty block id", async () => {
      const { canvas, manager, variables } = buildManager()
      const getVariables = jest.spyOn(variables, "getVariables")
      canvas.client.getAvailableActions = jest.fn().mockResolvedValue([])
      canvas.client.getVariables = jest.fn().mockResolvedValue([])
      canvas.client.getEvaluables = jest.fn().mockResolvedValue([])

      await manager.getBlockCapabilities("block-1")
      await manager.getBlockCapabilities("block-2")
      manager.invalidateCache("")

      await manager.getBlockCapabilities("block-1")
      await manager.getBlockCapabilities("block-2")

      expect(getVariables).toHaveBeenCalledTimes(4)
    })
  })
})
