import type { TBaseSymbol, TInkCanvas, TMath, TPointerInfo, TSymbol } from "@/iink"
import {
  EraseManager,
  loadMathTypesetter,
  mathNodePath,
  MathUtil,
  registerBuiltinSymbolUtils,
  setMathTypesetter,
  symbolRegistry,
  SymbolType,
} from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"
import { buildIICircle, buildIIEraser, buildIIImage, buildIIMath, buildIIStroke, buildIIText } from "../../helpers"

describe("EraseManager.ts", () => {
  test("should create", () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))
    expect(manager).toBeDefined()
    expect(manager.currentEraser).toBeUndefined()
  })

  describe("writing process", () => {
    const canvas = createCanvasMock()
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.client.addStrokes = jest.fn(() => Promise.resolve(undefined))
    canvas.client.eraseStrokes = jest.fn(() => Promise.resolve())

    const manager = new EraseManager(asCanvas(canvas))
    manager.renderer.drawSymbol = jest.fn()
    manager.renderer.removeSymbol = jest.fn()
    canvas.init()

    test("should init currentEraser", async () => {
      expect(manager.currentEraser).toBeUndefined()
      const info = {
        pointer: { dt: 1, p: 0.5, x: 1, y: 1 },
      } as TPointerInfo
      manager.start(info)
      expect(manager.currentEraser).toBeDefined()
      expect(manager.currentEraser?.type).toBe(SymbolType.Eraser)
      expect(manager.currentEraser?.pointers).toHaveLength(1)
      expect(manager.renderer.drawSymbol).toHaveBeenCalledTimes(1)
      expect(manager.renderer.drawSymbol).toHaveBeenCalledWith(manager.currentEraser)
    })
    test("should update currentEraser", async () => {
      const info = {
        pointer: { dt: 1, p: 0.5, x: 15, y: 15 },
      } as TPointerInfo
      manager.continue(info)
      expect(manager.currentEraser).toBeDefined()
      expect(manager.currentEraser?.type).toBe(SymbolType.Eraser)
      expect(manager.currentEraser?.pointers).toHaveLength(2)
      expect(manager.renderer.drawSymbol).toHaveBeenCalledTimes(1)
      expect(manager.renderer.drawSymbol).toHaveBeenCalledWith(manager.currentEraser)
    })
    test("should complete erasing", async () => {
      const eraserId = manager.currentEraser!.id
      const strokeToErase = buildIIStroke()
      canvas.model.addSymbol(strokeToErase)
      manager.deletingIds.add(strokeToErase.id)
      const circleToErase = buildIICircle()
      canvas.model.addSymbol(circleToErase)
      manager.deletingIds.add(circleToErase.id)
      canvas.model.addSymbol(buildIIStroke())

      const info = {
        pointer: { dt: 1, p: 0.5, x: 20, y: 20 },
      } as TPointerInfo
      await manager.end(info)
      expect(manager.currentEraser).toBeUndefined()
      expect(manager.renderer.removeSymbol).toHaveBeenCalledTimes(1)
      expect(manager.renderer.removeSymbol).toHaveBeenNthCalledWith(1, eraserId)

      expect(canvas.removeSymbols).toHaveBeenNthCalledWith(1, [strokeToErase.id, circleToErase.id])
    })
    test("should throw error if continu when currentEraser is undefine", async () => {
      const info = {
        pointer: { dt: 1, p: 0.5, x: 20, y: 20 },
      } as TPointerInfo
      expect(manager.currentEraser).toBeUndefined()
      expect(() => manager.continue(info)).toThrow("Can't update current eraser because currentEraser is undefined")
    })
  })
})

describe("partial character erase", () => {
  /**
   * Regression for IIC-1971: the partial-erase branch mutated the clone `model.symbols` had just
   * handed it, drew the result, and never stored it — so the deleted characters were back on the
   * next redraw from the document.
   */
  test("should store the remaining characters in the model, not only draw them", async () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))

    const text = buildIIText({
      chars: [
        {
          id: "c1",
          label: "a",
          color: "#000",
          fontSize: 10,
          fontWeight: "normal",
          bounds: { x: 0, y: 0, width: 5, height: 10 },
        },
        {
          id: "c2",
          label: "b",
          color: "#000",
          fontSize: 10,
          fontWeight: "normal",
          bounds: { x: 5, y: 0, width: 5, height: 10 },
        },
      ],
    })
    canvas.model.addSymbol(text)

    manager.currentEraser = buildIIEraser()
    manager.charsToDelete.set(text.id, new Set(["c1"]))

    await manager.end({ pointer: { x: 0, y: 0, dt: 0, p: 1 }, pointerType: "pen" } as TPointerInfo)

    const stored = canvas.model.getSymbol(text.id) as typeof text
    expect(stored.chars.map((c) => c.id)).toEqual(["c2"])
  })
})

describe("hit-testing an unregistered symbol type", () => {
  /**
   * `continue()` hit-tests every symbol in the document, including types an integrator registered
   * without a `SymbolUtil` — a document-wide scan must not abort erasing over one bad symbol.
   */
  test("skips it without throwing and still erases a normal stroke at the same spot", () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))

    const box = { x: 5, y: 5, width: 4, height: 4 }
    const orphan = {
      ...(buildIIStroke({ box }) as unknown as TBaseSymbol),
      type: "no-such-type",
      id: "orphan-1",
    } as unknown as TSymbol
    canvas.model.addSymbol(orphan)

    const realStroke = buildIIStroke({ box })
    canvas.model.addSymbol(realStroke)

    manager.currentEraser = buildIIEraser({ box: { x: 7, y: 7, width: 0, height: 0 }, nbPoint: 1 })
    manager.currentEraser.style.width = 20

    expect(() =>
      manager.continue({ pointer: { x: 7, y: 7, dt: 0, p: 1 }, pointerType: "pen" } as TPointerInfo)
    ).not.toThrow()

    expect(manager.deletingIds.has(orphan.id)).toBe(false)
    expect(manager.deletingIds.has(realStroke.id)).toBe(true)
  })
})

describe("plain Ink hit-testing avoids redundant geometry recomputation", () => {
  /**
   * `IModel.strokes` (the plain-Ink branch) is a live array, never frozen by a store — unlike
   * `IIModel.symbols`, which is a frozen store record cached by `SymbolGeometry`. Hit-testing an
   * unfrozen stroke through three separate accessor calls (bounds/edges/vertices) recomputes the
   * whole geometry three times over on every pointermove; going through one `SymbolGeometry.of()`
   * call must bring that back down to once.
   */
  test("computes a stroke's geometry once per hit-test, not three times", () => {
    registerBuiltinSymbolUtils()
    const strokeUtil = symbolRegistry.getUtil(SymbolType.Stroke)!
    const buildGeometrySpy = jest.spyOn(strokeUtil, "getGeometry")

    const stroke = buildIIStroke({ box: { x: 5, y: 5, width: 4, height: 4 } })
    const canvas = {
      model: { strokes: [stroke], symbols: [] },
      configuration: { grabber: {} },
      renderer: { drawSymbol: jest.fn(), updateDeletingState: jest.fn() },
    } as unknown as TInkCanvas
    const manager = new EraseManager(canvas)
    manager.currentEraser = buildIIEraser({ box: { x: 7, y: 7, width: 0, height: 0 }, nbPoint: 1 })
    manager.currentEraser.style.width = 20

    buildGeometrySpy.mockClear()
    manager.continue({ pointer: { x: 7, y: 7, dt: 0, p: 1 }, pointerType: "pen" } as TPointerInfo)

    expect(buildGeometrySpy).toHaveBeenCalledTimes(1)
    expect(manager.deletingIds.has(stroke.id)).toBe(true)

    buildGeometrySpy.mockRestore()
  })
  describe("locked symbols", () => {
    const setup = () => {
      const canvas = createCanvasMock()
      const manager = new EraseManager(asCanvas(canvas))
      manager.renderer.drawSymbol = jest.fn()
      manager.renderer.updateDeletingState = jest.fn()
      const locked: TSymbol = { ...buildIIStroke(), locked: true }
      canvas.model.addSymbol(locked)
      manager.start({ pointer: { dt: 1, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      return { canvas, manager, locked }
    }

    test("a locked symbol under the eraser is never marked for deletion", () => {
      const { manager, locked } = setup()
      manager.continue({ pointer: { dt: 2, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      expect(manager.deletingIds.has(locked.id)).toBe(false)
      expect(manager.renderer.updateDeletingState).not.toHaveBeenCalled()
    })

    test("the refusal is reported once per gesture, not on every pointer move", () => {
      const { canvas, manager, locked } = setup()
      manager.continue({ pointer: { dt: 2, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      manager.continue({ pointer: { dt: 3, p: 0.5, x: 7, y: 7 } } as TPointerInfo)
      expect(canvas.event.emitLockedRefused).toHaveBeenCalledTimes(1)
      expect(canvas.event.emitLockedRefused).toHaveBeenCalledWith([locked])
    })

    test("a new gesture reports the refusal again", async () => {
      const { canvas, manager } = setup()
      await manager.end({ pointer: { dt: 2, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      manager.start({ pointer: { dt: 3, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      manager.continue({ pointer: { dt: 4, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      expect(canvas.event.emitLockedRefused).toHaveBeenCalledTimes(2)
    })
  })

  describe("images", () => {
    test("an image under the eraser stays, the ink drawn over it goes", () => {
      registerBuiltinSymbolUtils()
      const canvas = createCanvasMock()
      const manager = new EraseManager(asCanvas(canvas))
      manager.renderer.drawSymbol = jest.fn()
      manager.renderer.updateDeletingState = jest.fn()
      const image = buildIIImage({ box: { x: 0, y: 0, width: 100, height: 100 } })
      const stroke = buildIIStroke()
      canvas.model.addSymbol(image)
      canvas.model.addSymbol(stroke)
      manager.start({ pointer: { dt: 1, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      manager.continue({ pointer: { dt: 2, p: 0.5, x: 6, y: 6 } } as TPointerInfo)
      // on the image's border too
      manager.continue({ pointer: { dt: 3, p: 0.5, x: 0, y: 50 } } as TPointerInfo)
      expect(manager.deletingIds.has(image.id)).toBe(false)
      expect(manager.deletingIds.has(stroke.id)).toBe(true)
    })
  })
})

describe("partial erase of typeset math", () => {
  const box = { x: 0, y: 0, width: 200, height: 200 }
  const identity = (): DOMMatrix =>
    ({
      a: 1,
      b: 0,
      c: 0,
      d: 1,
      e: 0,
      f: 0,
      inverse: identity,
      multiply: identity,
    }) as unknown as DOMMatrix

  beforeAll(async () => {
    registerBuiltinSymbolUtils()
    await loadMathTypesetter()
  })
  afterAll(() => setMathTypesetter(undefined))

  /** A math whose typeset drawing sits in the mock's layer, as the renderer would have put it */
  const drawnMath = (canvas: ReturnType<typeof createCanvasMock>, latex: string): TMath => {
    const math = buildIIMath("", { boundingBox: box })
    math.latex = latex
    canvas.model.addSymbol(math)
    canvas.renderer.layer.appendChild(new MathUtil().getSVGElement(math))
    return math
  }
  const rootOf = (canvas: ReturnType<typeof createCanvasMock>, math: TMath): Element =>
    canvas.renderer.layer.querySelector(`[id="${math.id}"] [data-mml-node="math"]`)!
  const leaf = (root: Element, latex: string): Element => root.querySelector(`[data-latex="${latex}"]`)!
  const pointerAt = (x: number, y: number) => ({ pointer: { x, y, dt: 0, p: 1 }, pointerType: "pen" }) as TPointerInfo

  test("rewrites the LaTeX without the erased part, as one update of the math", async () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))
    const math = drawnMath(canvas, "x^{2}+1")
    manager.currentEraser = buildIIEraser()
    manager.mathUnitsToDelete.set(math.id, [mathNodePath(leaf(rootOf(canvas, math), "1"))])

    await manager.end(pointerAt(-500, -500))

    expect(canvas.updateSymbols).toHaveBeenCalledWith([math.id], expect.any(Function))
    expect((canvas.model.getSymbol(math.id) as TMath).latex).toBe("x^{2}+")
  })

  test("removes the math once every leaf is erased", async () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))
    const math = drawnMath(canvas, "\\frac{1}{2}")
    const root = rootOf(canvas, math)
    manager.currentEraser = buildIIEraser()
    manager.mathUnitsToDelete.set(math.id, [mathNodePath(leaf(root, "1")), mathNodePath(leaf(root, "2"))])

    await manager.end(pointerAt(-500, -500))

    expect(canvas.removeSymbols).toHaveBeenCalledWith([math.id])
    expect(canvas.updateSymbols).not.toHaveBeenCalled()
  })

  test("marks only the parts whose drawing the eraser runs over", () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))
    const math = drawnMath(canvas, "x^{2}+1")
    const one = leaf(rootOf(canvas, math), "1")
    // jsdom lays nothing out: the "1" is drawn at (100, 100), everything else far away
    Object.defineProperty(global.SVGElement.prototype, "getScreenCTM", {
      writable: true,
      configurable: true,
      value: identity,
    })
    Object.defineProperty(global.SVGElement.prototype, "getBBox", {
      writable: true,
      configurable: true,
      value(this: Element) {
        return one.contains(this)
          ? { x: 100, y: 100, width: 10, height: 10 }
          : { x: 1000, y: 1000, width: 1, height: 1 }
      },
    })
    manager.start(pointerAt(105, 105))

    manager.continue(pointerAt(105, 105))

    expect(manager.mathUnitsToDelete.get(math.id)).toEqual([mathNodePath(one)])
    expect(manager.deletingIds.has(math.id)).toBe(true)
    // Only what goes is greyed, not the whole math
    expect(canvas.renderer.layer.querySelector(".ms-deleting")).toBe(one)
  })

  test("leaves the math whole and nothing greyed when the gesture is interrupted", () => {
    const canvas = createCanvasMock()
    const manager = new EraseManager(asCanvas(canvas))
    const math = drawnMath(canvas, "x^{2}+1")
    const one = leaf(rootOf(canvas, math), "1")
    const parts = [mathNodePath(one)]
    manager.currentEraser = buildIIEraser()
    manager.deletingIds.add(math.id)
    manager.mathUnitsToDelete.set(math.id, parts)
    manager.typesetMath.showErasing(math, parts)
    expect(canvas.renderer.layer.querySelector(".ms-deleting")).toBe(one)

    manager.cancel()

    expect(canvas.renderer.layer.querySelector(".ms-deleting")).toBeNull()
    expect(manager.mathUnitsToDelete.size).toBe(0)
    expect(manager.currentEraser).toBeUndefined()
  })
})
