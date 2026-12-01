import { createLockIcon, type InteractiveInkCanvas, Minimap, SvgElementRole } from "@/iink"

import { LeftClickEventMock } from "../__mocks__/EventMock"

function buildMockCanvas(overrides: Record<string, unknown> = {}): InteractiveInkCanvas {
  const mockMainLayer = document.createElementNS("http://www.w3.org/2000/svg", "svg")

  return {
    model: { symbols: [] },
    configuration: { cssVars: undefined },
    renderer: {
      getRenderingContext: jest.fn(() => mockMainLayer),
      getViewBox: jest.fn(() => ({ x: 0, y: 0, width: 800, height: 600 })),
      getBounds: jest.fn(() => ({ x: 0, y: 0, width: 1000, height: 1000 })),
      setViewBox: jest.fn(),
    },
    getSymbolsBounds: jest.fn(() => ({ x: 10, y: 20, width: 200, height: 100 })),
    ...overrides,
  } as unknown as InteractiveInkCanvas
}

describe("Minimap", () => {
  describe("constructor", () => {
    it("should create container with default dimensions", () => {
      const minimap = new Minimap(buildMockCanvas())
      const el = minimap.getElement()
      expect(el.style.width).toBe(`${Minimap.DEFAULT_WIDTH}px`)
      expect(el.style.height).toBe(`${Minimap.DEFAULT_HEIGHT}px`)
    })

    it("should create container with custom dimensions", () => {
      const minimap = new Minimap(buildMockCanvas(), { width: 300, height: 200 })
      const el = minimap.getElement()
      expect(el.style.width).toBe("300px")
      expect(el.style.height).toBe("200px")
    })

    it("should contain an SVG element", () => {
      const minimap = new Minimap(buildMockCanvas())
      const svg = minimap.getElement().querySelector("svg")
      expect(svg).not.toBeNull()
    })
  })

  describe("getElement", () => {
    it("should return the same container element each time", () => {
      const minimap = new Minimap(buildMockCanvas())
      expect(minimap.getElement()).toBe(minimap.getElement())
    })
  })

  describe("attach", () => {
    it("should append element to the given parent", () => {
      const parent = document.createElement("div")
      document.body.appendChild(parent)
      const minimap = new Minimap(buildMockCanvas())

      minimap.attach(parent)

      expect(parent.contains(minimap.getElement())).toBe(true)
      parent.remove()
    })

    it("should call getViewBox and getBounds on attach", () => {
      const parent = document.createElement("div")
      document.body.appendChild(parent)
      const canvas = buildMockCanvas()
      const minimap = new Minimap(canvas)

      minimap.attach(parent)

      expect(canvas.renderer.getViewBox).toHaveBeenCalled()
      expect(canvas.renderer.getBounds).toHaveBeenCalled()
      parent.remove()
    })
  })

  describe("detach", () => {
    it("should remove element from DOM", () => {
      const parent = document.createElement("div")
      document.body.appendChild(parent)
      const minimap = new Minimap(buildMockCanvas())
      minimap.attach(parent)

      minimap.detach()

      expect(parent.contains(minimap.getElement())).toBe(false)
      parent.remove()
    })
  })

  describe("destroy", () => {
    it("should remove element from DOM", () => {
      const parent = document.createElement("div")
      document.body.appendChild(parent)
      const minimap = new Minimap(buildMockCanvas())
      minimap.attach(parent)

      minimap.destroy()

      expect(parent.contains(minimap.getElement())).toBe(false)
      parent.remove()
    })
  })

  describe("navigation", () => {
    it("should call setViewBox when clicking the minimap", () => {
      const parent = document.createElement("div")
      document.body.appendChild(parent)
      const canvas = buildMockCanvas()
      const minimap = new Minimap(canvas, { width: 200, height: 150 })
      minimap.attach(parent)

      const el = minimap.getElement()
      const event = new LeftClickEventMock("pointerdown", {
        clientX: 100,
        clientY: 75,
        pressure: 1,
        pointerType: "mouse",
      })
      el.dispatchEvent(event)

      expect(canvas.renderer.setViewBox).toHaveBeenCalled()
      parent.remove()
    })
  })

  describe("mutation sync throttling", () => {
    it("coalesces multiple mutation batches within the same animation frame into a single sync", async () => {
      const canvas = buildMockCanvas()
      new Minimap(canvas)
      const mainLayer = canvas.renderer.getRenderingContext()

      mainLayer.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "g"))
      await Promise.resolve()
      mainLayer.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "g"))
      await Promise.resolve()

      // Both mutations landed before the animation frame fired — sync must not have run yet.
      expect(canvas.renderer.getBounds).not.toHaveBeenCalled()

      await new Promise((resolve) => requestAnimationFrame(resolve))

      expect(canvas.renderer.getBounds).toHaveBeenCalledTimes(1)
    })

    it("does not sync after destroy even if a frame was already scheduled", async () => {
      const canvas = buildMockCanvas()
      const minimap = new Minimap(canvas)
      const mainLayer = canvas.renderer.getRenderingContext()

      mainLayer.appendChild(document.createElementNS("http://www.w3.org/2000/svg", "g"))
      await Promise.resolve()

      minimap.destroy()
      await new Promise((resolve) => requestAnimationFrame(resolve))

      expect(canvas.renderer.getBounds).not.toHaveBeenCalled()
    })
  })

  describe("content copy", () => {
    it("leaves out a refused-change padlock, which lives on the canvas for a moment only", async () => {
      const canvas = buildMockCanvas()
      const minimap = new Minimap(canvas)
      const mainLayer = canvas.renderer.getRenderingContext()
      const symbol = document.createElementNS("http://www.w3.org/2000/svg", "g")
      mainLayer.appendChild(symbol)
      mainLayer.appendChild(createLockIcon({ x: 0, y: 0 }))

      await Promise.resolve()
      await new Promise((resolve) => requestAnimationFrame(resolve))

      const copy = minimap.getElement()
      expect(copy.querySelector(`[role=${SvgElementRole.Lock}]`)).toBeNull()
      expect(copy.querySelectorAll("g").length).toBeGreaterThan(0)
    })
  })

  describe("incremental copy", () => {
    const SVG_NS = "http://www.w3.org/2000/svg"

    const flush = async () => {
      await Promise.resolve()
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }

    const symbolElement = (id: string, transform?: string): SVGGElement => {
      const g = document.createElementNS(SVG_NS, "g")
      g.setAttribute("id", id)
      g.setAttribute("data-symbol", id)
      if (transform) {
        g.setAttribute("transform", transform)
      }
      g.appendChild(document.createElementNS(SVG_NS, "path"))
      return g
    }

    const setup = async (ids: string[]) => {
      const canvas = buildMockCanvas()
      const minimap = new Minimap(canvas)
      const mainLayer = canvas.renderer.getRenderingContext()
      ids.forEach((id) => mainLayer.appendChild(symbolElement(id)))
      minimap.attach(document.createElement("div"))
      await flush()
      const copy = () => Array.from(minimap.getElement().querySelector("svg > g")!.children)
      return { mainLayer, copy }
    }

    it("keeps the copies of untouched symbols when one is added", async () => {
      const { mainLayer, copy } = await setup(["a", "b"])
      const before = copy()

      mainLayer.appendChild(symbolElement("c"))
      await flush()

      const after = copy()
      expect(after.map((el) => el.getAttribute("data-symbol"))).toEqual(["a", "b", "c"])
      expect(after[0]).toBe(before[0])
      expect(after[1]).toBe(before[1])
    })

    it("drops the copy of a removed symbol", async () => {
      const { mainLayer, copy } = await setup(["a", "b", "c"])

      mainLayer.children[1].remove()
      await flush()

      expect(copy().map((el) => el.getAttribute("data-symbol"))).toEqual(["a", "c"])
    })

    it("copies a replaced element again and keeps its place", async () => {
      const { mainLayer, copy } = await setup(["a", "b", "c"])
      const before = copy()

      mainLayer.children[1].replaceWith(symbolElement("b", "matrix(1, 0, 0, 1, 5, 5)"))
      await flush()

      const after = copy()
      expect(after.map((el) => el.getAttribute("data-symbol"))).toEqual(["a", "b", "c"])
      expect(after[1]).not.toBe(before[1])
      expect(after[1].getAttribute("transform")).toBe("matrix(1, 0, 0, 1, 5, 5)")
    })

    it("carries a matrix and classes written onto a symbol in place with the next change", async () => {
      const { mainLayer, copy } = await setup(["a"])
      const before = copy()[0]

      mainLayer.children[0].setAttribute("transform", "matrix(1, 0, 0, 1, 10, 0)")
      mainLayer.children[0].setAttribute("class", "locked")
      mainLayer.appendChild(symbolElement("b"))
      await flush()

      expect(copy()[0]).toBe(before)
      expect(before.getAttribute("transform")).toBe("matrix(1, 0, 0, 1, 10, 0)")
      expect(before.getAttribute("class")).toBe("locked")
    })

    it("does not sync for a matrix written in place alone, which a drag does on every frame", async () => {
      const { mainLayer, copy } = await setup(["a"])

      mainLayer.children[0].setAttribute("transform", "matrix(1, 0, 0, 1, 10, 0)")
      await flush()

      expect(copy()[0].hasAttribute("transform")).toBe(false)
    })

    it("never carries the ids of the canvas", async () => {
      const { mainLayer, copy } = await setup(["a"])

      mainLayer.appendChild(symbolElement("b"))
      await flush()

      expect(copy().some((el) => el.hasAttribute("id"))).toBe(false)
    })
  })

  describe("document bounds", () => {
    const flush = async () => {
      await Promise.resolve()
      await new Promise((resolve) => requestAnimationFrame(resolve))
    }

    // Every frame of a pan changes the viewBox and syncs the minimap, hidden or not: measuring every
    // symbol again for bounds that only the content can change cost ~1 ms a frame on 4419 strokes.
    it("measures the symbols again only once the content changed", async () => {
      const model = { symbols: [{ id: "a" }], version: 1 }
      const canvas = buildMockCanvas({ model })
      const minimap = new Minimap(canvas)
      minimap.attach(document.createElement("div"))
      const mainLayer = canvas.renderer.getRenderingContext()

      mainLayer.setAttribute("viewBox", "10 10 800 600")
      await flush()
      expect(canvas.getSymbolsBounds).toHaveBeenCalledTimes(1)

      model.version = 2
      mainLayer.setAttribute("viewBox", "20 20 800 600")
      await flush()
      expect(canvas.getSymbolsBounds).toHaveBeenCalledTimes(2)
    })
  })

  describe("DEFAULT_WIDTH / DEFAULT_HEIGHT", () => {
    it("should have sensible defaults", () => {
      expect(Minimap.DEFAULT_WIDTH).toBeGreaterThan(0)
      expect(Minimap.DEFAULT_HEIGHT).toBeGreaterThan(0)
    })
  })
})
