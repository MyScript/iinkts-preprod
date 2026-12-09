import type { TMenuItemOptions } from "@/iink"
import { IIJiixQueryManager, IIMathManager, IIMenuContext } from "@/iink"

import { asCanvas, createCanvasMock } from "../__mocks__/createCanvasMock"
import { buildIIStroke, StubMenuItem } from "../helpers"

const ONLY_MATH_MENU_CONFIG = {
  edit: false,
  decorator: false,
  reorder: false,
  export: false,
  convert: false,
  group: false,
  duplicate: false,
  remove: false,
  selectAll: false,
  math: true,
}

function buildCanvasWithRealJiixAndMath() {
  const canvas = createCanvasMock()
  const mutableCanvas = canvas as unknown as Record<string, unknown>
  mutableCanvas.jiix = new IIJiixQueryManager(asCanvas(canvas))
  mutableCanvas.math = new IIMathManager(asCanvas(canvas))
  return canvas
}

function mockBlockActions(
  canvas: ReturnType<typeof createCanvasMock>,
  perBlock: Record<string, { actions: string[]; variableCount: number; evaluableCount: number }>
) {
  canvas.client.getAvailableActions = jest.fn().mockImplementation(async (id: string) => perBlock[id]?.actions ?? [])
  canvas.client.getVariables = jest
    .fn()
    .mockImplementation(async (id: string) =>
      Array.from({ length: perBlock[id]?.variableCount ?? 0 }, (_, i) => ({ name: `v${i}`, value: i }))
    )
  canvas.client.getEvaluables = jest
    .fn()
    .mockImplementation(async (id: string) =>
      Array.from({ length: perBlock[id]?.evaluableCount ?? 0 }, (_, i) => ({ inputName: `x${i}`, outputName: `f${i}` }))
    )
}

async function updateAndFlush(menuContext: IIMenuContext) {
  menuContext.show()
  await (menuContext as unknown as { updateMathMenu(): Promise<void> }).updateMathMenu()
}

function getMathMenuElement(menuContext: IIMenuContext): HTMLElement {
  return menuContext.wrapper!.querySelector("#ms-menu-context-math") as HTMLElement
}

describe("IIMenuContext.ts", () => {
  describe("updateMathMenu - multi-block selection", () => {
    test("shows the Math menu with capabilities AND-aggregated across two fully-selected Math blocks", async () => {
      const canvas = buildCanvasWithRealJiixAndMath()
      const stroke1 = buildIIStroke()
      const stroke2 = buildIIStroke()
      canvas.model.addSymbol(stroke1)
      canvas.model.addSymbol(stroke2)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Math",
          id: "MainBlock",
          version: "3",
          elements: [
            { id: "block-1", type: "Math" as never, items: [{ type: "stroke", id: "s1", "full-id": stroke1.id }] },
            { id: "block-2", type: "Math" as never, items: [{ type: "stroke", id: "s2", "full-id": stroke2.id }] },
          ],
        },
      })
      canvas.jiix.invalidateIndex()
      canvas.model.selectSymbol(stroke1.id)
      canvas.model.selectSymbol(stroke2.id)
      mockBlockActions(canvas, {
        "block-1": { actions: ["numerical-computation", "verification"], variableCount: 1, evaluableCount: 0 },
        "block-2": { actions: ["verification"], variableCount: 1, evaluableCount: 0 },
      })

      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      await updateAndFlush(menuContext)

      const mathMenu = getMathMenuElement(menuContext)
      expect(mathMenu.style.display).not.toBe("none")
      const editVariablesButton = mathMenu.querySelector("#ms-menu-context-math-variables") as HTMLButtonElement
      const computeButton = mathMenu.querySelector("#ms-menu-context-math-numerical-computation") as HTMLButtonElement
      expect(editVariablesButton.style.display).not.toBe("none") // true AND true
      expect(computeButton.style.display).toBe("none") // true AND false
      const checkButton = mathMenu.querySelector("#ms-menu-context-math-check-expression") as HTMLButtonElement
      expect(checkButton.style.display).not.toBe("none") // true AND true
    })

    test("hides the Math menu when a non-Math block is fully selected alongside a Math block", async () => {
      const canvas = buildCanvasWithRealJiixAndMath()
      const mathStroke = buildIIStroke()
      const textStroke = buildIIStroke()
      canvas.model.addSymbol(mathStroke)
      canvas.model.addSymbol(textStroke)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Math",
          id: "MainBlock",
          version: "3",
          elements: [
            { id: "block-1", type: "Math" as never, items: [{ type: "stroke", id: "s1", "full-id": mathStroke.id }] },
            {
              id: "block-2",
              type: "Text" as never,
              label: "hello",
              items: [{ type: "stroke", id: "s2", "full-id": textStroke.id }],
            },
          ],
        },
      })
      canvas.jiix.invalidateIndex()
      canvas.model.selectSymbol(mathStroke.id)
      canvas.model.selectSymbol(textStroke.id)
      mockBlockActions(canvas, {})

      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      await updateAndFlush(menuContext)

      expect(getMathMenuElement(menuContext).style.display).toBe("none")
      expect(canvas.client.getAvailableActions).not.toHaveBeenCalled()
    })

    test("hides the Math menu when the selection includes a stroke outside any complete block", async () => {
      const canvas = buildCanvasWithRealJiixAndMath()
      const blockStroke = buildIIStroke()
      const looseStroke = buildIIStroke()
      canvas.model.addSymbol(blockStroke)
      canvas.model.addSymbol(looseStroke)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Math",
          id: "MainBlock",
          version: "3",
          elements: [
            { id: "block-1", type: "Math" as never, items: [{ type: "stroke", id: "s1", "full-id": blockStroke.id }] },
          ],
        },
      })
      canvas.jiix.invalidateIndex()
      canvas.model.selectSymbol(blockStroke.id)
      canvas.model.selectSymbol(looseStroke.id)
      mockBlockActions(canvas, {})

      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      await updateAndFlush(menuContext)

      expect(getMathMenuElement(menuContext).style.display).toBe("none")
      expect(canvas.client.getAvailableActions).not.toHaveBeenCalled()
    })

    test("shows the Math menu for a single fully-selected Math block (regression)", async () => {
      const canvas = buildCanvasWithRealJiixAndMath()
      const stroke = buildIIStroke()
      canvas.model.addSymbol(stroke)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Math",
          id: "MainBlock",
          version: "3",
          elements: [
            { id: "block-1", type: "Math" as never, items: [{ type: "stroke", id: "s1", "full-id": stroke.id }] },
          ],
        },
      })
      canvas.jiix.invalidateIndex()
      canvas.model.selectSymbol(stroke.id)
      mockBlockActions(canvas, {
        "block-1": { actions: ["numerical-computation"], variableCount: 0, evaluableCount: 1 },
      })

      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      await updateAndFlush(menuContext)

      const mathMenu = getMathMenuElement(menuContext)
      expect(mathMenu.style.display).not.toBe("none")
      const computeButton = mathMenu.querySelector("#ms-menu-context-math-numerical-computation") as HTMLButtonElement
      const evaluateButton = mathMenu.querySelector("#ms-menu-context-math-evaluate") as HTMLButtonElement
      expect(computeButton.style.display).not.toBe("none")
      expect(evaluateButton.style.display).not.toBe("none")
    })

    test("hides the Math menu when nothing is selected", async () => {
      const canvas = buildCanvasWithRealJiixAndMath()
      mockBlockActions(canvas, {})

      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      await updateAndFlush(menuContext)

      expect(getMathMenuElement(menuContext).style.display).toBe("none")
    })
  })

  describe("updateMathMenu - server answer", () => {
    const CAPABILITY_ITEMS = ["variables", "numerical-computation", "check-expression", "evaluate", "force-compute"]

    function buildMenuOnOneMathBlock() {
      const canvas = buildCanvasWithRealJiixAndMath()
      const stroke = buildIIStroke()
      canvas.model.addSymbol(stroke)
      canvas.model.mergeExport({
        "application/vnd.myscript.jiix": {
          type: "Math",
          id: "MainBlock",
          version: "3",
          elements: [
            { id: "block-1", type: "Math" as never, items: [{ type: "stroke", id: "s1", "full-id": stroke.id }] },
          ],
        },
      })
      canvas.jiix.invalidateIndex()
      canvas.model.selectSymbol(stroke.id)
      mockBlockActions(canvas, { "block-1": { actions: [], variableCount: 1, evaluableCount: 1 } })
      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", ONLY_MATH_MENU_CONFIG)
      menuContext.render(canvas.layers.rendering)
      return { canvas, menuContext }
    }

    function visibleCapabilityItems(menuContext: IIMenuContext): string[] {
      const mathMenu = getMathMenuElement(menuContext)
      return CAPABILITY_ITEMS.filter(
        (item) => (mathMenu.querySelector(`#ms-menu-context-math-${item}`) as HTMLElement).style.display !== "none"
      )
    }

    test("hides the items that depend on the block while the server answers", () => {
      const { canvas, menuContext } = buildMenuOnOneMathBlock()
      canvas.client.getAvailableActions = jest.fn().mockReturnValue(new Promise(() => undefined))

      menuContext.show()

      expect(getMathMenuElement(menuContext).style.display).not.toBe("none")
      expect(visibleCapabilityItems(menuContext)).toEqual([])
    })

    test("keeps those items hidden when the server fails", async () => {
      const { canvas, menuContext } = buildMenuOnOneMathBlock()
      canvas.client.getAvailableActions = jest.fn().mockRejectedValue(new Error("solver down"))

      await updateAndFlush(menuContext)

      expect(visibleCapabilityItems(menuContext)).toEqual([])
    })

    test("an answer for an earlier opening does not overwrite the latest one", async () => {
      const { canvas, menuContext } = buildMenuOnOneMathBlock()
      let answerEarlier: (actions: string[]) => void = () => undefined
      canvas.client.getAvailableActions = jest
        .fn()
        .mockReturnValueOnce(new Promise<string[]>((resolve) => (answerEarlier = resolve)))
        .mockResolvedValue([])

      menuContext.show()
      await updateAndFlush(menuContext)
      answerEarlier(["numerical-computation"])
      await new Promise((resolve) => setTimeout(resolve, 0))

      expect(visibleCapabilityItems(menuContext)).toEqual(["variables", "evaluate"])
    })
  })

  describe("destroy", () => {
    test("destroys every rendered context menu and clears the map", () => {
      const canvas = createCanvasMock()
      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context")
      menuContext.render(canvas.layers.rendering)

      const contextMenus = (menuContext as unknown as { items: Map<string, { destroy: () => void }> }).items
      expect(contextMenus.size).toBeGreaterThan(0)
      const destroySpies = Array.from(contextMenus.values()).map((contextMenu) => jest.spyOn(contextMenu, "destroy"))

      menuContext.destroy()

      destroySpies.forEach((spy) => expect(spy).toHaveBeenCalledTimes(1))
      expect(contextMenus.size).toBe(0)
    })

    test("removes the scroll listener from the rendering layer", () => {
      const canvas = createCanvasMock()
      const removeSpy = jest.spyOn(canvas.layers.rendering, "removeEventListener")
      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context")
      menuContext.render(canvas.layers.rendering)

      menuContext.destroy()

      expect(removeSpy).toHaveBeenCalledWith("scroll", expect.any(Function))
    })
  })
})

describe("IIMenuContext zones", () => {
  class ExtendedMenuContext extends IIMenuContext {
    extra: { key: string; options?: TMenuItemOptions }[] = []
    render(layer: HTMLElement): void {
      super.render(layer)
      this.extra.forEach(({ key, options }) => this.addItem(key, new StubMenuItem(key, this.canvas), options))
    }
  }

  function render(extra: { key: string; options?: TMenuItemOptions }[]) {
    const canvas = createCanvasMock()
    const menu = new ExtendedMenuContext(asCanvas(canvas))
    menu.extra = extra
    menu.render(canvas.layers.rendering)
    return menu
  }

  test("should add a list item to the list itself, after the built-in ones", () => {
    const menu = render([{ key: "extra-list" }])
    expect(menu.wrapper?.lastElementChild?.id).toBe("extra-list")
    expect(menu.wrapper?.querySelector(".ms-menu-context-bar")).toBeNull()
  })

  test("should put a bar item in a row of quick actions above the list", () => {
    const menu = render([{ key: "extra-bar", options: { zone: "bar" } }])
    const bar = menu.wrapper?.firstElementChild
    expect(bar?.classList.contains("ms-menu-context-bar")).toBe(true)
    expect(bar?.querySelector("#extra-bar")).not.toBeNull()
  })
  describe("lock item", () => {
    const render = (config: { lock: boolean }) => {
      const canvas = createCanvasMock()
      const stroke = buildIIStroke()
      canvas.model.addSymbol(stroke)
      canvas.model.selectSymbol(stroke.id)
      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", {
        ...ONLY_MATH_MENU_CONFIG,
        math: false,
        ...config,
      })
      menuContext.render(canvas.layers.rendering)
      return { canvas, menuContext, stroke }
    }
    const lockButton = (menuContext: IIMenuContext) =>
      menuContext.wrapper!.querySelector("#ms-menu-context-lock") as HTMLElement | null

    test("is shown by default and relabelled when the menu updates", () => {
      const { canvas, menuContext, stroke } = render({ lock: true })
      canvas.model.updateSymbol({ ...stroke, locked: true })

      menuContext.show()

      expect(lockButton(menuContext)?.style.display).not.toEqual("none")
      expect(lockButton(menuContext)?.textContent).toEqual("Unlock")
    })

    test("is left out when the integrator keeps locking to the API", () => {
      const { menuContext } = render({ lock: false })
      expect(lockButton(menuContext)).toBeNull()
    })
  })

  describe("group items", () => {
    const render = (group: boolean) => {
      const canvas = createCanvasMock()
      ;[buildIIStroke(), buildIIStroke()].forEach((s) => {
        canvas.model.addSymbol(s)
        canvas.model.selectSymbol(s.id)
      })
      const menuContext = new IIMenuContext(asCanvas(canvas), "ms-menu-context", {
        ...ONLY_MATH_MENU_CONFIG,
        math: false,
        group,
      })
      menuContext.render(canvas.layers.rendering)
      menuContext.show()
      return menuContext.wrapper!
    }

    test("shows Group for a selection of two loose symbols, and Ungroup only when there is a group", () => {
      const wrapper = render(true)
      const shown = (id: string) => (wrapper.querySelector(`#${id}`) as HTMLElement | null)?.style.display
      expect(shown("ms-menu-context-group")).not.toEqual("none")
      expect(shown("ms-menu-context-ungroup")).toEqual("none")
    })

    test("are left out with menu.context.group: false", () => {
      const wrapper = render(false)
      expect(wrapper.querySelector("#ms-menu-context-group")).toBeNull()
      expect(wrapper.querySelector("#ms-menu-context-ungroup")).toBeNull()
    })
  })
})
