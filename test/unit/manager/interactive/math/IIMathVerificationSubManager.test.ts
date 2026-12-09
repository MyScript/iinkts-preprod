import type { TJIIXMathElement, TMathCheckedEventDetail } from "@/iink"
import { CanvasEventName, IIMathVerificationSubManager, JIIXElementType } from "@/iink"

import { asCanvas, createCanvasMock } from "../../../__mocks__/createCanvasMock"

function mathBlock(id: string, label: string, x = 0): TJIIXMathElement {
  return { type: JIIXElementType.Math, id, label, "bounding-box": { x, y: 0, width: 10, height: 5 } }
}

function buildCanvas(blocks: TJIIXMathElement[] = [mathBlock("block-1", "2+3=5")]) {
  const canvas = createCanvasMock()
  setBlocks(canvas, blocks)
  return canvas
}

function setBlocks(canvas: ReturnType<typeof createCanvasMock>, blocks: TJIIXMathElement[]) {
  canvas.model.mergeExport({
    "application/vnd.myscript.jiix": { type: "Raw Content", id: "MainBlock", version: "3", elements: blocks },
  })
}

const badgeOf = (canvas: ReturnType<typeof createCanvasMock>, blockId: string) =>
  canvas.renderer.layer.querySelector(`[data-overlay="math-check"][data-block-id="${blockId}"]`)

describe("IIMathVerificationSubManager.ts", () => {
  describe("config", () => {
    test("does not check automatically by default", () => {
      const manager = new IIMathVerificationSubManager(asCanvas(createCanvasMock()))

      expect(manager.getConfig()).toEqual({ autoCheck: false, showBadge: true })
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

      await expect(manager.check("block-1", "manual")).resolves.toBe("IS_FALSE")

      expect(canvas.client.getDiagnostic).toHaveBeenCalledWith("block-1", "verification")
    })
  })

  describe("verdict", () => {
    const check = async (
      canvas: ReturnType<typeof createCanvasMock>,
      manager: IIMathVerificationSubManager,
      result: string,
      origin: "manual" | "auto" = "manual"
    ) => {
      canvas.client.getDiagnostic = jest.fn().mockResolvedValue(result)
      return manager.check("block-1", origin)
    }

    test("emits math-checked with the block, its label, the result and the origin", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      const details: TMathCheckedEventDetail[] = []
      canvas.event.addMathCheckedListener((detail) => details.push(detail))

      await check(canvas, manager, "IS_TRUE", "auto")

      expect(details).toEqual([{ blockId: "block-1", label: "2+3=5", result: "IS_TRUE", origin: "auto" }])
      expect(CanvasEventName.MATH_CHECKED).toBe("math-checked")
    })

    test.each([
      { result: "IS_TRUE", mark: "✓", verdict: "true" },
      { result: "IS_FALSE", mark: "✗", verdict: "false" },
    ])("draws a $mark badge on the right of a block found $verdict", async ({ result, mark, verdict }) => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))

      await check(canvas, manager, result, "auto")

      const badge = badgeOf(canvas, "block-1")
      expect(badge?.textContent).toContain(mark)
      expect(badge?.getAttribute("data-verdict")).toBe(verdict)
    })

    test("draws a ? badge explaining the code when a manual check cannot decide", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))

      await check(canvas, manager, "DIVISION_BY_ZERO")

      const badge = badgeOf(canvas, "block-1")
      expect(badge?.getAttribute("data-verdict")).toBe("undetermined")
      expect(badge?.textContent).toContain("?")
      expect(badge?.querySelector("title")?.textContent).toBeTruthy()
    })

    test("draws no badge when an automatic check cannot decide, and removes its earlier one", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      await check(canvas, manager, "IS_TRUE", "auto")

      await check(canvas, manager, "NO_VARIABLE", "auto")

      expect(badgeOf(canvas, "block-1")).toBeNull()
    })

    test("keeps the badge of a manual check an automatic one cannot decide", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      await check(canvas, manager, "NO_VARIABLE")

      await check(canvas, manager, "NO_VARIABLE", "auto")

      expect(badgeOf(canvas, "block-1")?.getAttribute("data-verdict")).toBe("undetermined")
    })

    test("replaces the badge of the block on a new verdict", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      await check(canvas, manager, "IS_TRUE")

      await check(canvas, manager, "IS_FALSE")

      expect(canvas.renderer.layer.querySelectorAll('[data-overlay="math-check"]')).toHaveLength(1)
      expect(badgeOf(canvas, "block-1")?.getAttribute("data-verdict")).toBe("false")
    })

    test("draws no badge with showBadge off, but still emits the event", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas), { showBadge: false })
      const listener = jest.fn()
      canvas.event.addMathCheckedListener(listener)

      await check(canvas, manager, "IS_TRUE")

      expect(badgeOf(canvas, "block-1")).toBeNull()
      expect(listener).toHaveBeenCalledTimes(1)
    })

    test("turning showBadge off then on removes then draws the badges again", async () => {
      const canvas = buildCanvas()
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      await check(canvas, manager, "IS_TRUE")

      manager.updateConfig({ showBadge: false })
      expect(badgeOf(canvas, "block-1")).toBeNull()

      manager.updateConfig({ showBadge: true })
      expect(badgeOf(canvas, "block-1")).not.toBeNull()
    })
  })

  describe("on synchronized", () => {
    const checked = async (canvas: ReturnType<typeof createCanvasMock>) => {
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      canvas.client.getDiagnostic = jest.fn().mockResolvedValue("IS_TRUE")
      await manager.check("block-1", "manual")
      return manager
    }

    test("moves the badge with its block", async () => {
      const canvas = buildCanvas()
      await checked(canvas)
      const before = badgeOf(canvas, "block-1")?.getAttribute("transform")

      setBlocks(canvas, [mathBlock("block-1", "2+3=5", 50)])
      canvas.event.emitSynchronized()

      expect(badgeOf(canvas, "block-1")?.getAttribute("transform")).not.toBe(before)
    })

    test("removes the badge of a block whose expression changed", async () => {
      const canvas = buildCanvas()
      await checked(canvas)

      setBlocks(canvas, [mathBlock("block-1", "2+3=6")])
      canvas.event.emitSynchronized()

      expect(badgeOf(canvas, "block-1")).toBeNull()
    })

    test("removes the badge of a block that is gone", async () => {
      const canvas = buildCanvas()
      await checked(canvas)

      setBlocks(canvas, [])
      canvas.event.emitSynchronized()

      expect(badgeOf(canvas, "block-1")).toBeNull()
    })
  })

  describe("clear", () => {
    const checkedBlocks = async () => {
      const canvas = buildCanvas([mathBlock("block-1", "2+3=5"), mathBlock("block-2", "1+1=3", 20)])
      const manager = new IIMathVerificationSubManager(asCanvas(canvas))
      canvas.client.getDiagnostic = jest.fn().mockResolvedValue("IS_TRUE")
      await manager.check("block-1", "manual")
      await manager.check("block-2", "manual")
      return { canvas, manager }
    }

    test("removes the badge of the given blocks only", async () => {
      const { canvas, manager } = await checkedBlocks()

      manager.clear(["block-1"])

      expect(badgeOf(canvas, "block-1")).toBeNull()
      expect(manager.hasBadge("block-1")).toBe(false)
      expect(badgeOf(canvas, "block-2")).not.toBeNull()
      expect(manager.hasBadge("block-2")).toBe(true)
    })

    test("removes every badge without blocks", async () => {
      const { canvas, manager } = await checkedBlocks()

      manager.clear()

      expect(badgeOf(canvas, "block-1")).toBeNull()
      expect(badgeOf(canvas, "block-2")).toBeNull()
    })

    test("does not draw a cleared badge again at the next synchronization", async () => {
      const { canvas, manager } = await checkedBlocks()

      manager.clear(["block-1"])
      canvas.event.emitSynchronized()

      expect(badgeOf(canvas, "block-1")).toBeNull()
    })

    test("removes a badge clicked on", async () => {
      const { canvas, manager } = await checkedBlocks()

      badgeOf(canvas, "block-1")!.dispatchEvent(new MouseEvent("click", { bubbles: true }))

      expect(badgeOf(canvas, "block-1")).toBeNull()
      expect(manager.hasBadge("block-1")).toBe(false)
      expect(badgeOf(canvas, "block-2")).not.toBeNull()
    })

    test("pressing a badge does not start a stroke", async () => {
      const { canvas } = await checkedBlocks()
      const onCanvasPointerDown = jest.fn()
      canvas.renderer.layer.addEventListener("pointerdown", onCanvasPointerDown)

      badgeOf(canvas, "block-1")!.dispatchEvent(new Event("pointerdown", { bubbles: true }))

      expect(onCanvasPointerDown).not.toHaveBeenCalled()
    })

    test("has no badge to clear when badges are hidden", async () => {
      const { manager } = await checkedBlocks()

      manager.updateConfig({ showBadge: false })

      expect(manager.hasBadge("block-1")).toBe(false)
    })
  })

  test("removes its badges when destroyed", async () => {
    const canvas = buildCanvas()
    const manager = new IIMathVerificationSubManager(asCanvas(canvas))
    canvas.client.getDiagnostic = jest.fn().mockResolvedValue("IS_TRUE")
    await manager.check("block-1", "manual")

    manager.destroy()

    expect(badgeOf(canvas, "block-1")).toBeNull()
  })
})
