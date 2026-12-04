import { IIMathVerificationSubManager } from "@/iink"

import { asCanvas, createCanvasMock } from "../../../__mocks__/createCanvasMock"

describe("IIMathVerificationSubManager.ts", () => {
  describe("config", () => {
    test("does not check automatically by default", () => {
      const manager = new IIMathVerificationSubManager(asCanvas(createCanvasMock()))

      expect(manager.getConfig()).toEqual({ autoCheck: false })
    })

    test("merges the config given at load time and later updates", () => {
      const manager = new IIMathVerificationSubManager(asCanvas(createCanvasMock()), { autoCheck: true })
      expect(manager.getConfig().autoCheck).toBe(true)

      manager.updateConfig({ autoCheck: false })

      expect(manager.getConfig().autoCheck).toBe(false)
    })

    test("returns a copy of its config", () => {
      const manager = new IIMathVerificationSubManager(asCanvas(createCanvasMock()))

      manager.getConfig().autoCheck = true

      expect(manager.getConfig().autoCheck).toBe(false)
    })
  })

  describe("check", () => {
    test("asks the server for the verification diagnostic of the block", async () => {
      const canvas = createCanvasMock()
      canvas.client.getDiagnostic = jest.fn().mockResolvedValue("IS_FALSE")
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))

      await expect(manager.check("block-1")).resolves.toBe("IS_FALSE")

      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-1", "verification")
    })
  })
})
