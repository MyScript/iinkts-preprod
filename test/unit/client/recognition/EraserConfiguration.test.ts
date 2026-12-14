import { DefaultEraserConfiguration, eraserForServer } from "@/iink"

describe("EraserConfiguration.ts", () => {
  test("should send no eraser option by default", () => {
    expect(DefaultEraserConfiguration).toEqual({})
  })

  test.each([
    { policy: "precise" as const, erasePrecisely: true },
    { policy: "content" as const, erasePrecisely: false },
  ])("should write erase-policy $policy as erase-precisely for a server below 4.6.0", ({ policy, erasePrecisely }) => {
    expect(eraserForServer({ "erase-policy": policy }, "4.5.4")).toEqual({ "erase-precisely": erasePrecisely })
  })

  test("should let erase-policy win over erase-precisely for a server below 4.6.0", () => {
    const eraser = eraserForServer({ "erase-policy": "precise", "erase-precisely": false }, "4.5.4")

    expect(eraser).toEqual({ "erase-precisely": true })
  })

  test("should keep erase-policy for a server from 4.6.0", () => {
    const eraser = { "erase-policy": "precise" as const }

    expect(eraserForServer(eraser, "4.6.0")).toBe(eraser)
  })

  test("should keep an eraser without erase-policy whatever the server", () => {
    const eraser = { "erase-precisely": true }

    expect(eraserForServer(eraser, "4.5.4")).toBe(eraser)
  })
})
