import {
  ClientError,
  type IIJiixQueryManager,
  IIMathDiagnosticChecker,
  MathSolverError,
  type Modal,
  TranslationsFr,
  Translator,
} from "@/iink"

import { asCanvas, createCanvasMock } from "../__mocks__/createCanvasMock"

describe("IIMathDiagnosticChecker.ts", () => {
  let canvas: ReturnType<typeof createCanvasMock>

  beforeEach(() => {
    canvas = createCanvasMock({
      jiix: {
        getBlockLabel: jest.fn().mockImplementation((id: string) => {
          if (id === "block-1") {
            return "x + 1"
          }
          if (id === "block-2") {
            return "2y"
          }
          return "Unknown"
        }),
      } as unknown as IIJiixQueryManager,
    })

    // The modal shows the errors itself: it asks the client, not canvas.math, which would also report them
    canvas.client.getDiagnostic = jest.fn().mockImplementation((_id: string, type: string) => {
      if (type === "numerical-computation") {
        return Promise.resolve("compute_ok")
      }
      if (type === "evaluation") {
        return Promise.resolve("eval_ok")
      }
      return Promise.resolve("unknown")
    })
  })

  afterEach(() => {
    document.body.innerHTML = ""
  })

  test("should instantiate with canvas and jiixBlockIds", () => {
    const jiixBlockIds = ["block-1", "block-2"]

    const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)
    expect(checker).toBeDefined()
  })

  test("should deduplicate jiixBlockIds in constructor", () => {
    const jiixBlockIds = ["block-1", "block-1", "block-2"]

    const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)
    expect(checker).toBeDefined()
  })

  describe("show()", () => {
    test("should fetch diagnostics for all blocks", async () => {
      const jiixBlockIds = ["block-1", "block-2"]

      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)

      // Mock modal to prevent actual DOM operations
      const showSpy = jest.fn(() => document.createElement("div"))
      checker["createModalContent"] = showSpy

      await checker.show()

      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-1", "numerical-computation")
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-1", "evaluation")
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-1", "verification")
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-2", "numerical-computation")
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-2", "evaluation")

      showSpy.mockRestore()
    })

    test("should show the verification of each block", async () => {
      canvas.client.getDiagnostic = jest.fn().mockResolvedValue("IS_FALSE")
      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), ["block-1"])

      await checker.show()

      const sections = canvas.layers.ui.root.querySelectorAll(".ms-diagnostic-subsection")
      expect(sections).toHaveLength(3)
      expect(sections[2].textContent).toContain("Expression Check")
      expect(sections[2].textContent).toContain("IS_FALSE")
      expect(sections[2].textContent).toContain("Expression Is False")
      checker.close()
    })

    test("should show a task the server fails as an error, keeping the other tasks of the block", async () => {
      canvas.client.getDiagnostic = jest.fn().mockImplementation(async (id: string, task: string) => {
        if (task === "verification") {
          throw new MathSolverError("get-diagnostic", id, {
            type: "error",
            code: "math-solver.error",
            message: "verification action is not supported by basic solver",
          })
        }
        return "ALLOWED"
      })
      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), ["block-1"])

      await checker.show()

      const sections = canvas.layers.ui.root.querySelectorAll(".ms-diagnostic-subsection")
      expect(sections).toHaveLength(3)
      expect(sections[0].textContent).toContain("ALLOWED")
      expect(sections[2].textContent).toContain("math-solver.error")
      expect(sections[2].textContent).toContain(ClientError.SYMBOLIC_SOLVER_NOT_LICENSED)
      expect(canvas.manageError).not.toHaveBeenCalled()
      checker.close()
    })

    test("should explain in the canvas language a task the certificate does not enable the symbolic solver for", async () => {
      const frCanvas = createCanvasMock({ i18n: new Translator(undefined, "fr_FR") })
      frCanvas.client.getDiagnostic = jest.fn().mockImplementation(async (id: string, task: string) => {
        if (task === "verification") {
          throw new MathSolverError("get-diagnostic", id, {
            type: "error",
            code: "math-solver.error",
            message: "verification action is not supported by basic solver",
          })
        }
        return "ALLOWED"
      })
      const checker = new IIMathDiagnosticChecker(asCanvas(frCanvas), ["block-1"])

      await checker.show()

      const sections = frCanvas.layers.ui.root.querySelectorAll(".ms-diagnostic-subsection")
      expect(sections[2].textContent).toContain(TranslationsFr["math.diagnostic.symbolicSolverNotLicensed"])
      expect(sections[2].textContent).not.toContain(ClientError.SYMBOLIC_SOLVER_NOT_LICENSED)
      checker.close()
    })

    test("should skip empty block ids", async () => {
      const jiixBlockIds = ["", "block-2"]

      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)

      const showSpy = jest.fn(() => document.createElement("div"))
      checker["createModalContent"] = showSpy

      await checker.show()

      // Only block-2 should be called
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-2", "numerical-computation")
      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-2", "evaluation")

      showSpy.mockRestore()
    })
  })

  describe("close()", () => {
    test("should close and destroy modal", () => {
      const jiixBlockIds = ["block-1"]

      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)

      // Create a mock modal
      const mockModal = {
        destroy: jest.fn(),
        open: jest.fn(),
      }
      checker["modal"] = mockModal as unknown as Modal

      checker.close()

      expect(mockModal.destroy).toHaveBeenCalled()
    })

    test("should handle close when no modal exists", () => {
      const jiixBlockIds = ["block-1"]

      const checker = new IIMathDiagnosticChecker(asCanvas(canvas), jiixBlockIds)

      expect(() => checker.close()).not.toThrow()
    })
  })
})
