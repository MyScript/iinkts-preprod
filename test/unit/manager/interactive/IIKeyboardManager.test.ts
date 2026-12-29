import type { InteractiveInkCanvas } from "@/iink"
import { CanvasTool, IIKeyboardManager } from "@/iink"

function buildMockCanvas() {
  const symbolsSelected: { id: string }[] = []
  return {
    tool: CanvasTool.Write,
    model: { symbolsSelected },
    copy: jest.fn(),
    paste: jest.fn(() => Promise.resolve()),
    importImage: jest.fn(() => Promise.resolve()),
    cut: jest.fn(() => Promise.resolve()),
    undo: jest.fn(() => Promise.resolve()),
    redo: jest.fn(() => Promise.resolve()),
    removeSymbols: jest.fn(() => Promise.resolve()),
    groupSymbols: jest.fn(() => Promise.resolve([])),
    ungroupSymbols: jest.fn(() => Promise.resolve([])),
    writer: { grabber: { isCapturing: false } },
    eraser: { grabber: { isCapturing: false } },
    selector: { drawSelectedGroup: jest.fn(), grabber: { isCapturing: false } },
    zoomToFit: jest.fn(),
    renderer: {
      getZoom: jest.fn(() => 1),
      setZoom: jest.fn(),
      pan: jest.fn(),
      parent: { clientWidth: 800, clientHeight: 600 },
    },
    configuration: { menu: { enable: true, search: { enable: true, shortcut: true } } },
    menu: {
      action: { update: jest.fn() },
      search: { open: jest.fn() },
    },
  }
}

describe("IIKeyboardManager", () => {
  let manager: IIKeyboardManager
  let mockCanvas: ReturnType<typeof buildMockCanvas>

  beforeEach(() => {
    mockCanvas = buildMockCanvas()

    manager = new IIKeyboardManager(mockCanvas as unknown as InteractiveInkCanvas)
  })

  afterEach(() => {
    manager.detach()
  })

  describe("attach / detach", () => {
    it("should attach event listeners", () => {
      const addEventListenerSpy = jest.spyOn(window, "addEventListener")

      manager.attach()

      expect(addEventListenerSpy).toHaveBeenCalledWith("keydown", expect.any(Function))
      expect(addEventListenerSpy).toHaveBeenCalledWith("keyup", expect.any(Function))

      addEventListenerSpy.mockRestore()
    })

    it("should detach event listeners", () => {
      const removeEventListenerSpy = jest.spyOn(window, "removeEventListener")

      manager.attach()
      manager.detach()

      expect(removeEventListenerSpy).toHaveBeenCalledWith("keydown", expect.any(Function))
      expect(removeEventListenerSpy).toHaveBeenCalledWith("keyup", expect.any(Function))

      removeEventListenerSpy.mockRestore()
    })
  })

  describe("handleKeyDown", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should switch to Move tool when Ctrl is pressed", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Move)
    })

    it("should switch to Move tool when Meta (Cmd) is pressed", () => {
      const event = new KeyboardEvent("keydown", { metaKey: true })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Move)
    })

    it("should not switch if already in Move mode", () => {
      mockCanvas.tool = CanvasTool.Move

      const event = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Move)
    })

    it("should not switch to Move when symbols are selected", () => {
      mockCanvas.tool = CanvasTool.Select
      mockCanvas.model.symbolsSelected = [{ id: "sym-1" }]

      const event = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Select)
    })

    it("should switch to Move when Ctrl pressed and no selection", () => {
      mockCanvas.tool = CanvasTool.Write
      mockCanvas.model.symbolsSelected = []

      const event = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Move)
    })

    it("should ignore keydown in INPUT elements", () => {
      const input = document.createElement("input")
      document.body.appendChild(input)

      const event = new KeyboardEvent("keydown", { ctrlKey: true, bubbles: true })
      Object.defineProperty(event, "target", { value: input, configurable: true })

      input.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Write)

      document.body.removeChild(input)
    })

    it("should ignore keydown in TEXTAREA elements", () => {
      const textarea = document.createElement("textarea")
      document.body.appendChild(textarea)

      const event = new KeyboardEvent("keydown", { ctrlKey: true, bubbles: true })
      Object.defineProperty(event, "target", { value: textarea, configurable: true })

      textarea.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Write)

      document.body.removeChild(textarea)
    })
  })

  describe("while the user types in an element of the host page", () => {
    const append = (html: string): HTMLElement => {
      const host = document.createElement("div")
      host.innerHTML = html
      document.body.appendChild(host)
      return host
    }
    /** An editor inside a web component: the window sees the event as coming from the component */
    const inShadow = (html: string): HTMLElement => {
      const root = append("").attachShadow({ mode: "open" })
      root.innerHTML = html
      return root.querySelector<HTMLElement>("[data-focus]")!
    }
    const inPage = (html: string): HTMLElement => append(html).querySelector<HTMLElement>("[data-focus]")!

    const editors: [string, () => HTMLElement][] = [
      ["a contenteditable element", () => inPage("<div contenteditable data-focus></div>")],
      ["a plaintext-only element", () => inPage('<div contenteditable="plaintext-only" data-focus></div>')],
      ["a child of a contenteditable element", () => inPage('<div contenteditable="true"><p data-focus></p></div>')],
      [
        "a contenteditable=false part of an editor",
        () => inPage('<div contenteditable="true"><span contenteditable="false" data-focus></span></div>'),
      ],
      ["an input in a web component", () => inShadow("<input data-focus>")],
      ["a contenteditable element in a web component", () => inShadow("<div contenteditable data-focus></div>")],
    ]

    beforeEach(() => {
      manager.attach()
      mockCanvas.model.symbolsSelected.push({ id: "stroke-1" })
    })
    afterEach(() => {
      document.body.innerHTML = ""
    })

    const press = (target: HTMLElement, key: string, ctrlKey = false): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", { key, ctrlKey, bubbles: true, composed: true, cancelable: true })
      target.dispatchEvent(event)
      return event
    }

    it.each(editors)("should leave Delete and Backspace to %s", (_name, build) => {
      const target = build()

      const events = [press(target, "Delete"), press(target, "Backspace")]

      expect(mockCanvas.removeSymbols).not.toHaveBeenCalled()
      expect(events.map(({ defaultPrevented }) => defaultPrevented)).toEqual([false, false])
    })

    it.each(editors)("should leave the Ctrl shortcuts to %s", (_name, build) => {
      const target = build()

      const events = ["z", "c", "x", "Control"].map((key) => press(target, key, true))

      expect(events.some(({ defaultPrevented }) => defaultPrevented)).toBe(false)
      expect(mockCanvas.undo).not.toHaveBeenCalled()
      expect(mockCanvas.copy).not.toHaveBeenCalled()
      expect(mockCanvas.cut).not.toHaveBeenCalled()
      expect(mockCanvas.tool).toBe(CanvasTool.Write)
    })

    it.each([
      ["a plain element", "<div data-focus></div>"],
      ["a contenteditable=false element", '<div contenteditable="false" data-focus></div>'],
    ])("should still handle the keys pressed on %s", (_name, html) => {
      press(inPage(html), "Delete")

      expect(mockCanvas.removeSymbols).toHaveBeenCalledWith(["stroke-1"])
    })
  })

  describe("handleKeyUp", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should restore previous tool when Ctrl is released", () => {
      mockCanvas.tool = CanvasTool.Select

      // Press Ctrl to switch to Move
      const keydownEvent = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(keydownEvent)
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Release Ctrl to restore previous tool
      const keyupEvent = new KeyboardEvent("keyup", { ctrlKey: false })
      window.dispatchEvent(keyupEvent)

      expect(mockCanvas.tool).toBe(CanvasTool.Select)
    })

    it("should restore previous tool when Meta is released", () => {
      mockCanvas.tool = CanvasTool.Erase

      // Press Meta to switch to Move
      const keydownEvent = new KeyboardEvent("keydown", { metaKey: true })
      window.dispatchEvent(keydownEvent)
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Release Meta to restore previous tool
      const keyupEvent = new KeyboardEvent("keyup", { metaKey: false })
      window.dispatchEvent(keyupEvent)

      expect(mockCanvas.tool).toBe(CanvasTool.Erase)
    })

    it("should not restore tool if Ctrl was not pressed", () => {
      mockCanvas.tool = CanvasTool.Write

      const event = new KeyboardEvent("keyup", { ctrlKey: false })
      window.dispatchEvent(event)

      expect(mockCanvas.tool).toBe(CanvasTool.Write)
    })
  })

  describe("keyboard shortcut flow", () => {
    it("should handle complete Ctrl+Move flow", () => {
      manager.attach()

      mockCanvas.tool = CanvasTool.Write

      // Press Ctrl
      const keydown = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(keydown)
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Release Ctrl
      const keyup = new KeyboardEvent("keyup", { ctrlKey: false })
      window.dispatchEvent(keyup)
      expect(mockCanvas.tool).toBe(CanvasTool.Write)
    })

    it("should not switch twice if Ctrl is pressed multiple times", () => {
      manager.attach()

      mockCanvas.tool = CanvasTool.Select

      // First Ctrl press
      const keydown1 = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(keydown1)
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Second Ctrl press (holding)
      const keydown2 = new KeyboardEvent("keydown", { ctrlKey: true })
      window.dispatchEvent(keydown2)
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Release Ctrl
      const keyup = new KeyboardEvent("keyup", { ctrlKey: false })
      window.dispatchEvent(keyup)
      expect(mockCanvas.tool).toBe(CanvasTool.Select)
    })
  })

  describe("group shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })
    const press = (init: KeyboardEventInit): KeyboardEvent => {
      const event = new KeyboardEvent("keydown", { cancelable: true, ...init })
      window.dispatchEvent(event)
      return event
    }

    it("groups the selection on Ctrl+G and Cmd+G", () => {
      mockCanvas.model.symbolsSelected.push({ id: "a" }, { id: "b" })
      expect(press({ ctrlKey: true, key: "g" }).defaultPrevented).toBe(true)
      press({ metaKey: true, key: "G" })
      expect(mockCanvas.groupSymbols).toHaveBeenNthCalledWith(1, ["a", "b"])
      expect(mockCanvas.groupSymbols).toHaveBeenCalledTimes(2)
    })

    it("ungroups the selection on Ctrl+Shift+G", () => {
      mockCanvas.model.symbolsSelected.push({ id: "a" })
      expect(press({ ctrlKey: true, shiftKey: true, key: "G" }).defaultPrevented).toBe(true)
      expect(mockCanvas.ungroupSymbols).toHaveBeenCalledWith(["a"])
      expect(mockCanvas.groupSymbols).not.toHaveBeenCalled()
    })

    it("leaves Ctrl+G to the browser when nothing is selected", () => {
      expect(press({ ctrlKey: true, key: "g" }).defaultPrevented).toBe(false)
      expect(mockCanvas.groupSymbols).not.toHaveBeenCalled()
    })
  })

  describe("undo / redo shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should call canvas.undo on Ctrl+Z", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "z" })
      window.dispatchEvent(event)
      expect(mockCanvas.undo).toHaveBeenCalledTimes(1)
      expect(mockCanvas.redo).not.toHaveBeenCalled()
    })

    it("should call canvas.redo on Ctrl+Shift+Z", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, shiftKey: true, key: "z" })
      window.dispatchEvent(event)
      expect(mockCanvas.redo).toHaveBeenCalledTimes(1)
      expect(mockCanvas.undo).not.toHaveBeenCalled()
    })

    it("should call canvas.redo on Ctrl+Y", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "y" })
      window.dispatchEvent(event)
      expect(mockCanvas.redo).toHaveBeenCalledTimes(1)
    })

    it("should call canvas.undo on Meta+Z (Mac)", () => {
      const event = new KeyboardEvent("keydown", { metaKey: true, key: "z" })
      window.dispatchEvent(event)
      expect(mockCanvas.undo).toHaveBeenCalledTimes(1)
    })

    it("should call canvas.redo on Meta+Shift+Z (Mac)", () => {
      const event = new KeyboardEvent("keydown", { metaKey: true, shiftKey: true, key: "z" })
      window.dispatchEvent(event)
      expect(mockCanvas.redo).toHaveBeenCalledTimes(1)
    })

    it("should NOT switch to Move tool on Ctrl+Z", () => {
      mockCanvas.tool = CanvasTool.Write
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "z" })
      window.dispatchEvent(event)
      expect(mockCanvas.tool).toBe(CanvasTool.Write)
    })
  })

  describe("copy / paste / cut shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should call canvas.copy on Ctrl+C", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "c" })
      window.dispatchEvent(event)
      expect(mockCanvas.copy).toHaveBeenCalledTimes(1)
    })

    it("should call canvas.copy on Meta+C (Mac)", () => {
      const event = new KeyboardEvent("keydown", { metaKey: true, key: "c" })
      window.dispatchEvent(event)
      expect(mockCanvas.copy).toHaveBeenCalledTimes(1)
    })

    // jsdom has no ClipboardEvent: a plain event carries the clipboard files
    const pasteEvent = (files: File[] = []) => {
      const event = new Event("paste", { cancelable: true })
      Object.defineProperty(event, "clipboardData", { value: { files } })
      return event
    }
    const pressCtrlV = () => window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "v" }))

    it("should call canvas.paste on Ctrl+V", () => {
      pressCtrlV()
      window.dispatchEvent(pasteEvent())
      expect(mockCanvas.paste).toHaveBeenCalledTimes(1)
      expect(mockCanvas.importImage).not.toHaveBeenCalled()
    })

    it("should import a picture held by the system clipboard instead of pasting the copied symbols", () => {
      const file = new File(["x"], "board.png", { type: "image/png" })
      pressCtrlV()
      const event = pasteEvent([file])
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
      expect(mockCanvas.importImage).toHaveBeenCalledWith(file)
      expect(mockCanvas.paste).not.toHaveBeenCalled()
    })

    it("should paste the copied symbols when the browser sends no paste event", () => {
      jest.useFakeTimers()
      try {
        pressCtrlV()
        jest.runAllTimers()
        expect(mockCanvas.paste).toHaveBeenCalledTimes(1)
      } finally {
        jest.useRealTimers()
      }
    })

    it("should paste once, whether the paste event or the fallback comes first", () => {
      jest.useFakeTimers()
      try {
        pressCtrlV()
        window.dispatchEvent(pasteEvent())
        jest.runAllTimers()
        expect(mockCanvas.paste).toHaveBeenCalledTimes(1)
      } finally {
        jest.useRealTimers()
      }
    })

    it.each(["c", "x"])(
      "should empty the system clipboard on Ctrl+%s, so a picture copied earlier is not pasted instead",
      (key) => {
        const writeText = jest.fn(() => Promise.resolve())
        Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true })
        try {
          window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key }))
          expect(writeText).toHaveBeenCalledWith("")
        } finally {
          Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
        }
      }
    )

    it("should still copy where the system clipboard is out of reach", () => {
      Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true })
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "c" }))
      expect(mockCanvas.copy).toHaveBeenCalledTimes(1)
    })

    it("should leave alone a paste it did not start, such as one in a text field", () => {
      window.dispatchEvent(pasteEvent([new File(["x"], "board.png", { type: "image/png" })]))
      expect(mockCanvas.importImage).not.toHaveBeenCalled()
      expect(mockCanvas.paste).not.toHaveBeenCalled()
    })

    it("should call canvas.cut on Ctrl+X", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "x" })
      window.dispatchEvent(event)
      expect(mockCanvas.cut).toHaveBeenCalledTimes(1)
    })

    it("should NOT switch to Move tool on Ctrl+C", () => {
      mockCanvas.tool = CanvasTool.Write
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "c" })
      window.dispatchEvent(event)
      expect(mockCanvas.tool).toBe(CanvasTool.Write)
    })

    it("should switch to Select tool on Ctrl+V and not restore previous tool on keyup", () => {
      mockCanvas.tool = CanvasTool.Write

      // Ctrl held → Move
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true }))
      expect(mockCanvas.tool).toBe(CanvasTool.Move)

      // Ctrl+V → Select once the symbols are pasted, clears #toolBeforeCtrl
      pressCtrlV()
      window.dispatchEvent(pasteEvent())
      expect(mockCanvas.tool).toBe(CanvasTool.Select)

      // Ctrl released → #toolBeforeCtrl is cleared → no restore
      window.dispatchEvent(new KeyboardEvent("keyup", { ctrlKey: false }))
      expect(mockCanvas.tool).toBe(CanvasTool.Select)
    })
  })

  describe("zoom shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should call zoomToFit on Ctrl+0", () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "0" }))
      expect(mockCanvas.zoomToFit).toHaveBeenCalledTimes(1)
    })

    it("should call zoomToFit on Ctrl+à (AZERTY unshifted 0)", () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "à" }))
      expect(mockCanvas.zoomToFit).toHaveBeenCalledTimes(1)
    })

    it("should zoom in on Ctrl++", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "+" }))
      expect(mockCanvas.renderer.setZoom).toHaveBeenCalledWith(IIKeyboardManager.ZOOM_STEP, 400, 300)
    })

    it("should zoom in on Ctrl+= (same physical key as +)", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "=" }))
      expect(mockCanvas.renderer.setZoom).toHaveBeenCalledWith(IIKeyboardManager.ZOOM_STEP, 400, 300)
    })

    it("should zoom out on Ctrl+-", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "-" }))
      expect(mockCanvas.renderer.setZoom).toHaveBeenCalledWith(1 / IIKeyboardManager.ZOOM_STEP, 400, 300)
    })

    it("should compound zoom level correctly", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(2)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "+" }))
      expect(mockCanvas.renderer.setZoom).toHaveBeenCalledWith(2 * IIKeyboardManager.ZOOM_STEP, 400, 300)
    })
  })

  describe("search shortcut", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should open the search bar on Ctrl+F instead of the browser's find", () => {
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "f", cancelable: true })
      window.dispatchEvent(event)
      expect(mockCanvas.menu.search.open).toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(true)
    })

    it("should open the search bar on Cmd+F", () => {
      window.dispatchEvent(new KeyboardEvent("keydown", { metaKey: true, key: "F" }))
      expect(mockCanvas.menu.search.open).toHaveBeenCalled()
    })

    it.each([
      ["the shortcut is off", { enable: true, search: { enable: true, shortcut: false } }],
      ["the search bar is off", { enable: true, search: { enable: false, shortcut: true } }],
      ["the menus are off", { enable: false, search: { enable: true, shortcut: true } }],
    ])("should leave Ctrl+F to the browser when %s", (_, menu) => {
      mockCanvas.configuration.menu = menu
      const event = new KeyboardEvent("keydown", { ctrlKey: true, key: "f", cancelable: true })
      window.dispatchEvent(event)
      expect(mockCanvas.menu.search.open).not.toHaveBeenCalled()
      expect(event.defaultPrevented).toBe(false)
    })
  })

  describe("pan shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should pan up on Ctrl+ArrowUp", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "ArrowUp" }))
      expect(mockCanvas.renderer.pan).toHaveBeenCalledWith(0, -IIKeyboardManager.PAN_STEP)
    })

    it("should pan down on Ctrl+ArrowDown", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "ArrowDown" }))
      expect(mockCanvas.renderer.pan).toHaveBeenCalledWith(0, IIKeyboardManager.PAN_STEP)
    })

    it("should pan left on Ctrl+ArrowLeft", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "ArrowLeft" }))
      expect(mockCanvas.renderer.pan).toHaveBeenCalledWith(-IIKeyboardManager.PAN_STEP, 0)
    })

    it("should pan right on Ctrl+ArrowRight", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(1)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "ArrowRight" }))
      expect(mockCanvas.renderer.pan).toHaveBeenCalledWith(IIKeyboardManager.PAN_STEP, 0)
    })

    it("should adjust pan step by zoom level", () => {
      mockCanvas.renderer.getZoom.mockReturnValue(2)
      window.dispatchEvent(new KeyboardEvent("keydown", { ctrlKey: true, key: "ArrowRight" }))
      expect(mockCanvas.renderer.pan).toHaveBeenCalledWith(IIKeyboardManager.PAN_STEP / 2, 0)
    })
  })

  describe("delete shortcuts", () => {
    beforeEach(() => {
      manager.attach()
    })

    it("should call removeSymbols on Delete when symbols are selected", () => {
      const fakeSymbol = { id: "sym-1" }
      mockCanvas.model.symbolsSelected = [fakeSymbol]

      const event = new KeyboardEvent("keydown", { key: "Delete" })
      window.dispatchEvent(event)

      expect(mockCanvas.removeSymbols).toHaveBeenCalledWith(["sym-1"])
    })

    it("should call removeSymbols on Backspace when symbols are selected", () => {
      const fakeSymbol = { id: "sym-2" }
      mockCanvas.model.symbolsSelected = [fakeSymbol]

      const event = new KeyboardEvent("keydown", { key: "Backspace" })
      window.dispatchEvent(event)

      expect(mockCanvas.removeSymbols).toHaveBeenCalledWith(["sym-2"])
    })

    it("should not call removeSymbols on Delete when nothing selected", () => {
      mockCanvas.model.symbolsSelected = []

      const event = new KeyboardEvent("keydown", { key: "Delete" })
      window.dispatchEvent(event)

      expect(mockCanvas.removeSymbols).not.toHaveBeenCalled()
    })
  })
})
