import type { TCanvasType, TInkCanvasDeprecatedOptions, TInkCanvasOptions } from "@/iink"
import { CanvasFactory, InkCanvas, InteractiveInkCanvas, InteractiveInkSSRCanvas } from "@/iink"

describe("CanvasFactory.ts", () => {
  const inkV2Options: TInkCanvasOptions = { configuration: { server: { version: "3.0.0" } } }
  const inkV1Options: TInkCanvasDeprecatedOptions = { configuration: { server: { version: "3.0.0" } } }

  afterEach(async () => {
    await CanvasFactory.clearInstances()
  })

  test("should throw when options is missing", async () => {
    // @ts-expect-error testing the runtime guard against a missing options argument
    await expect(CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", undefined)).rejects.toThrow(
      "Param 'options' missing"
    )
  })

  test("should create and initialize the requested canvas variant", async () => {
    const canvas = await CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", inkV2Options)
    expect(canvas).toBeInstanceOf(InkCanvas)
  })

  test("should register the created instance under its type", async () => {
    const canvas = await CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", inkV2Options)
    expect(CanvasFactory.getInstanceByType("INK_V2")).toBe(canvas)
  })

  test("should return the most recently created instance from getInstance", async () => {
    await CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", inkV2Options)
    const second = await CanvasFactory.createCanvas(document.createElement("div"), "INK_V1", inkV1Options)
    expect(CanvasFactory.getInstance()).toBe(second)
  })

  test("should destroy every previous instance before creating a new one, even of a different type", async () => {
    const first = await CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", inkV2Options)
    const destroySpy = jest.spyOn(first, "destroy")

    await CanvasFactory.createCanvas(document.createElement("div"), "INK_V1", inkV1Options)

    expect(destroySpy).toHaveBeenCalledTimes(1)
    expect(CanvasFactory.getInstanceByType("INK_V2")).toBeUndefined()
  })

  test("should destroy all instances and clear the registry on clearInstances", async () => {
    const canvas = await CanvasFactory.createCanvas(document.createElement("div"), "INK_V2", inkV2Options)
    const destroySpy = jest.spyOn(canvas, "destroy")

    await CanvasFactory.clearInstances()

    expect(destroySpy).toHaveBeenCalledTimes(1)
    expect(CanvasFactory.getInstance()).toBeUndefined()
  })

  describe("when the canvas fails to initialize", () => {
    const variants: TCanvasType[] = ["INTERACTIVE_INK", "INTERACTIVE_INK_SSR", "INK_V2"]
    let root: HTMLElement

    beforeEach(() => {
      root = document.createElement("div")
      // Without a version in the options, the canvas first asks the server for it
      for (const { prototype } of [InteractiveInkCanvas, InteractiveInkSSRCanvas, InkCanvas]) {
        jest.spyOn(prototype, "loadInfo").mockRejectedValue(new Error("server unreachable"))
      }
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    const failToCreate = async (type: TCanvasType) => {
      await expect(CanvasFactory.createCanvas(root, type, { configuration: {} })).rejects.toThrow("server unreachable")
      return root.iink!
    }

    test.each(variants)("should keep the error message of %s on screen", async (type) => {
      await failToCreate(type)
      expect(root.textContent).toContain("server unreachable")
      expect(CanvasFactory.getInstance()).toBeUndefined()
    })

    test.each(variants)("should destroy the failed %s when the next one is created", async (type) => {
      const failed = await failToCreate(type)
      const destroySpy = jest.spyOn(failed, "destroy")

      const canvas = await CanvasFactory.createCanvas(root, "INK_V2", inkV2Options)

      expect(destroySpy).toHaveBeenCalledTimes(1)
      expect(root.textContent).not.toContain("server unreachable")
      expect(root.querySelectorAll(".ms-layer-rendering")).toHaveLength(1)
      expect(root.iink).toBe(canvas)
    })

    test.each(variants)("should create the next canvas after the host destroyed the failed %s itself", async (type) => {
      const failed = await failToCreate(type)
      await failed.destroy()
      expect(root.childElementCount).toBe(0)

      const canvas = await CanvasFactory.createCanvas(root, "INK_V2", inkV2Options)

      expect(root.iink).toBe(canvas)
    })

    test.each(variants)("should destroy the failed %s once on clearInstances", async (type) => {
      const failed = await failToCreate(type)
      const destroySpy = jest.spyOn(failed, "destroy")

      await CanvasFactory.clearInstances()
      await CanvasFactory.clearInstances()

      expect(destroySpy).toHaveBeenCalledTimes(1)
      expect(root.childElementCount).toBe(0)
      expect(root.iink).toBeUndefined()
    })
  })
})
