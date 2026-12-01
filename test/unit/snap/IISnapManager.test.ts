import type { TPoint, TSegment, TSnapNudge } from "@/iink"
import { IIModel, IISnapManager, SVGRendererConst } from "@/iink"

import { asCanvas, createCanvasMock } from "../__mocks__/createCanvasMock"
import { buildIILine, buildIIStroke } from "../helpers"

describe("IISnapManager.ts", () => {
  test("should create", () => {
    const canvas = createCanvasMock()
    const manager = new IISnapManager(asCanvas(canvas))
    expect(manager).toBeDefined()
  })

  describe("snap point caches", () => {
    /** A model with two symbols, the first of them selected. */
    const setup = () => {
      const model = new IIModel()
      const selected = buildIIStroke({ box: { x: 0, y: 0, width: 10, height: 10 } })
      const other = buildIIStroke({ box: { x: 100, y: 100, width: 10, height: 10 } })
      model.addSymbol(selected)
      model.addSymbol(other)
      model.selectSymbol(selected.id)
      const canvas = createCanvasMock({ model })
      return { model, manager: new IISnapManager(asCanvas(canvas)), selected, other }
    }

    test("should reuse otherSnapPoints while nothing changes", () => {
      const { manager } = setup()
      expect(manager.otherSnapPoints).toBe(manager.otherSnapPoints)
    })

    test("should rebuild otherSnapPoints when the selection changes", () => {
      const { manager, model, other } = setup()
      const before = manager.otherSnapPoints
      model.selectSymbol(other.id)
      expect(manager.otherSnapPoints).not.toBe(before)
      // `other` is selected now, so it must no longer be offered as a snap target.
      expect(manager.otherSnapPoints).toHaveLength(0)
    })

    test("should rebuild otherSnapPoints when the document content changes", () => {
      const { manager, model } = setup()
      const before = manager.otherSnapPoints
      model.addSymbol(buildIIStroke({ box: { x: 200, y: 200, width: 10, height: 10 } }))
      expect(manager.otherSnapPoints).not.toBe(before)
      expect(manager.otherSnapPoints.length).toBeGreaterThan(before.length)
    })

    // `selectionSnapPoints` is read on every pointermove of every drag, and it lists the whole
    // document to filter the selection out of it. Nothing it depends on changes during a gesture:
    // `continue()` moves DOM elements, the model is only written at commit.
    test("should reuse selectionSnapPoints while nothing changes", () => {
      const { manager } = setup()
      expect(manager.selectionSnapPoints).toBe(manager.selectionSnapPoints)
    })

    test("should rebuild selectionSnapPoints when the selection changes", () => {
      const { manager, model, other } = setup()
      const before = manager.selectionSnapPoints
      model.selectSymbol(other.id)
      const after = manager.selectionSnapPoints
      expect(after).not.toBe(before)
      expect(after).not.toEqual(before)
    })

    test("should rebuild selectionSnapPoints when a selected symbol moves", () => {
      const { manager, model, selected } = setup()
      const before = manager.selectionSnapPoints
      const draft = model.draftSymbol(selected.id)
      if (!draft || !("pointers" in draft)) {
        throw new Error("expected a stroke draft")
      }
      draft.pointers.forEach((pointer) => {
        pointer.x += 50
        pointer.y += 50
      })
      model.updateSymbol(draft)
      const after = manager.selectionSnapPoints
      expect(after).not.toBe(before)
      expect(after).not.toEqual(before)
    })

    test("should rebuild selectionSnapPoints after the selection is reset", () => {
      const { manager, model } = setup()
      const before = manager.selectionSnapPoints
      model.resetSelection()
      expect(manager.selectionSnapPoints).not.toBe(before)
    })
  })

  describe("snap-to-element lines", () => {
    const lines: TSegment[] = [
      { p1: { x: 0, y: 0 }, p2: { x: 0, y: 20 } },
      { p1: { x: 20, y: 0 }, p2: { x: 20, y: 20 } },
    ]
    const drawnLines = (canvas: ReturnType<typeof createCanvasMock>) =>
      canvas.renderer.layer.querySelectorAll('line[role="snap-to-element"]')

    test("should draw one marked line per segment", () => {
      const canvas = createCanvasMock()
      const manager = new IISnapManager(asCanvas(canvas))
      manager.drawSnapToElementLines(lines)
      const drawn = drawnLines(canvas)
      expect(drawn).toHaveLength(2)
      drawn.forEach((line) => {
        expect(line.getAttribute("marker-start")).toBe(`url(#${SVGRendererConst.crossMarker})`)
        expect(line.getAttribute("marker-end")).toBe(`url(#${SVGRendererConst.crossMarker})`)
      })
    })

    // Cleared on every pointermove of a drag: a selector-based sweep of the renderer tested every
    // symbol of the document against it — ~2 ms a frame on 4419 strokes.
    test("should remove the lines it drew without sweeping the renderer", () => {
      const canvas = createCanvasMock()
      const manager = new IISnapManager(asCanvas(canvas))
      manager.drawSnapToElementLines(lines)
      manager.clearSnapToElementLines()
      expect(drawnLines(canvas)).toHaveLength(0)
      expect(canvas.renderer.clearElements).not.toHaveBeenCalled()
    })
  })

  describe("snapResize", () => {
    const canvas = createCanvasMock()
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.configuration.rendering.guides.gap = 10
    const manager = new IISnapManager(asCanvas(canvas))
    jest.spyOn(manager, "clearSnapToElementLines")
    const snapLines = () => canvas.renderer.layer.querySelectorAll('line[role="snap-to-element"]')

    beforeAll(async () => {
      await canvas.init()
    })

    test("should do nothing if configuration.symbol & configuration.guide are equal to false", () => {
      manager.snapConfiguration.guide = false
      manager.snapConfiguration.symbol = false
      expect(manager.snapResize({ x: 10, y: 10 })).toEqual({ x: 10, y: 10 })
      expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
    })

    test("should return guide point when configuration.guide is equal to true", () => {
      manager.snapConfiguration.guide = true
      manager.snapConfiguration.symbol = false
      expect(manager.snapResize({ x: 12, y: 32 })).toEqual({ x: 10, y: 30 })
      expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
    })

    describe("configuration.symbol", () => {
      beforeEach(async () => {
        manager.snapConfiguration.guide = false
        manager.snapConfiguration.symbol = true
      })
      afterEach(() => {
        canvas.model.clear()
      })
      test("should return origin point if no symbol into model", () => {
        expect(manager.snapResize({ x: 10, y: 10 })).toEqual({ x: 10, y: 10 })
        expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
      })
      test("should return the original point if point.x - symbol.x > snapThreshold & point.y - symbol.y > snapThreshold", () => {
        const point: TPoint = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: point.x + 2 * manager.snapThreshold,
          y: point.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: point.x + 3 * manager.snapThreshold,
          y: point.y + 4 * manager.snapThreshold,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapResize(point)).toEqual(point)
        expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
      })
      test("should return the closest symbol in x, then draw its snap line", () => {
        const point: TPoint = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: point.x + 2 * manager.snapThreshold,
          y: point.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: point.x + manager.snapThreshold / 2,
          y: point.y + 4 * manager.snapThreshold,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapResize(point)).toEqual({ x: end.x, y: point.y })
        expect(snapLines()).toHaveLength(1)
      })
      test("should return the closest symbol in y, then draw its snap line", () => {
        const point: TPoint = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: point.x + 2 * manager.snapThreshold,
          y: point.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: point.x + 3 * manager.snapThreshold,
          y: point.y + manager.snapThreshold / 2,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapResize(point)).toEqual({ x: point.x, y: end.y })
        expect(snapLines()).toHaveLength(1)
      })
      test("should return the closest symbols in x and y, then draw its snap line twice", () => {
        const point: TPoint = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: point.x + manager.snapThreshold / 3,
          y: point.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: point.x + 3 * manager.snapThreshold,
          y: point.y + manager.snapThreshold / 2,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapResize(point)).toEqual({ x: start.x, y: end.y })
        expect(snapLines()).toHaveLength(2)
      })
    })
  })

  describe("snapTranslate", () => {
    const canvas = createCanvasMock()
    canvas.client.init = jest.fn(() => Promise.resolve())
    canvas.configuration.rendering.guides.gap = 10
    const manager = new IISnapManager(asCanvas(canvas))
    const selectionSnapPointMock = { x: 25, y: 30 }
    Object.defineProperty(manager, "selectionSnapPoints", {
      get: jest.fn(() => [selectionSnapPointMock]),
    })
    jest.spyOn(manager, "clearSnapToElementLines")
    const snapLines = () => canvas.renderer.layer.querySelectorAll('line[role="snap-to-element"]')

    beforeAll(async () => {
      await canvas.init()
    })

    test("should do nothing if configuration.symbol & configuration.guide are equal to false", () => {
      manager.snapConfiguration.guide = false
      manager.snapConfiguration.symbol = false
      expect(manager.snapTranslate(10, 12)).toEqual({ x: 10, y: 12 })
      expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
    })

    test("should return a nudge to the nearest guide point when configuration.guide equals true", () => {
      manager.snapConfiguration.guide = true
      manager.snapConfiguration.symbol = false
      expect(manager.snapTranslate(30, 22)).toEqual({ x: 25, y: 20 })
      expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
    })

    describe("configuration.symbol", () => {
      beforeEach(async () => {
        manager.snapConfiguration.guide = false
        manager.snapConfiguration.symbol = true
      })
      afterEach(() => {
        canvas.model.clear()
      })

      test("should return origin nudge if no symbol into model", () => {
        expect(manager.snapTranslate(10, 10)).toEqual({ x: 10, y: 10 })
        expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
      })
      test("should return the original snap if the closest symbol.x and symbol.y is further than snapThreshold", () => {
        const nudge: TSnapNudge = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: nudge.x + 2 * manager.snapThreshold,
          y: nudge.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: nudge.x + 3 * manager.snapThreshold,
          y: nudge.y + 4 * manager.snapThreshold,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapTranslate(nudge.x, nudge.y)).toEqual(nudge)
        expect(manager.clearSnapToElementLines).toHaveBeenCalledTimes(1)
      })
      test("should return closest symbol x and drawLine", () => {
        const nudge: TSnapNudge = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + 2 * manager.snapThreshold,
          y: selectionSnapPointMock.y + nudge.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + manager.snapThreshold / 2,
          y: selectionSnapPointMock.y + nudge.y + 4 * manager.snapThreshold,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapTranslate(nudge.x, nudge.y)).toEqual({ x: end.x - selectionSnapPointMock.x, y: nudge.y })
        expect(snapLines()).toHaveLength(1)
      })
      test("should return closest symbol y and drawLine", () => {
        const nudge: TSnapNudge = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + 2 * manager.snapThreshold,
          y: selectionSnapPointMock.y + nudge.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + 3 * manager.snapThreshold,
          y: selectionSnapPointMock.y + nudge.y + manager.snapThreshold / 4,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapTranslate(nudge.x, nudge.y)).toEqual({ x: nudge.x, y: end.y - selectionSnapPointMock.y })
        expect(snapLines()).toHaveLength(1)
      })
      test("should return closest symbol x & y and 2 drawLine", () => {
        const nudge: TSnapNudge = {
          x: 42,
          y: 51,
        }
        const start: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + manager.snapThreshold / 3,
          y: selectionSnapPointMock.y + nudge.y + 2 * manager.snapThreshold,
        }
        const end: TPoint = {
          x: selectionSnapPointMock.x + nudge.x + 3 * manager.snapThreshold,
          y: selectionSnapPointMock.y + nudge.y + manager.snapThreshold / 2,
        }
        const line = buildIILine({ start, end })
        canvas.model.addSymbol(line)
        expect(manager.snapTranslate(nudge.x, nudge.y)).toEqual({
          x: start.x - selectionSnapPointMock.x,
          y: end.y - selectionSnapPointMock.y,
        })
        expect(snapLines()).toHaveLength(2)
      })
    })
  })

  describe("snapRotation", () => {
    const canvas = createCanvasMock()
    const manager = new IISnapManager(asCanvas(canvas))

    test("should do nothing if configuration.symbol & configuration.guide are equal to false", () => {
      manager.snapConfiguration.angle = 0
      expect(manager.snapRotation(12)).toEqual(12)
    })

    test("should return guide point when configuration.guide is equal to true", () => {
      manager.snapConfiguration.angle = 20
      expect(manager.snapRotation(12)).toEqual(20)
    })
  })
})
