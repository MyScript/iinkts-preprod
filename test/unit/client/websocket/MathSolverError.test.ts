import { ClientError, MathSolverError } from "@/iink"

describe("MathSolverError.ts", () => {
  test("should explain a task the server's certificate does not enable the symbolic solver for", () => {
    const serverMessage = "getDiagnostic failed: verification action is not supported by basic solver"
    const error = new MathSolverError("get-diagnostic", "block-1", {
      type: "error",
      code: "math-solver.error",
      message: serverMessage,
    })
    expect(error.message).toEqual(ClientError.SYMBOLIC_SOLVER_NOT_LICENSED)
    expect(error.serverMessage).toEqual(serverMessage)
    expect(error.code).toEqual("math-solver.error")
  })

  test("should keep the server message of any other error", () => {
    const error = new MathSolverError("get-diagnostic", "block-1", { type: "error", message: "nope", code: "c" })
    expect(error.message).toEqual("nope")
    expect(error.serverMessage).toEqual("nope")
  })

  test("should fall back to the unknown error without a server message", () => {
    const error = new MathSolverError("get-variable-definitions", undefined, { type: "error" })
    expect(error.message).toEqual(ClientError.UNKNOWN)
    expect(error.serverMessage).toBeUndefined()
  })
})
