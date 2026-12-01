import type { TStroke } from "@/iink"
import {
  CurrentSymbolCanvas,
  EdgeDecoration,
  EdgeUtil,
  registerBuiltinSymbolUtils,
  ShapeUtil,
  StrokeUtil,
} from "@/iink"

function writtenStroke(count: number, color = "#ff0000"): TStroke {
  const stroke = StrokeUtil.createEmpty({ width: 4, color, opacity: 0.5 }, "mouse", 0)
  for (let i = 0; i < count; i++) {
    StrokeUtil.addPointer(stroke, { x: i * 3, y: Math.sin(i / 5) * 20, p: 0.5, dt: i * 8 })
  }
  return stroke
}

function setup() {
  const surface = new CurrentSymbolCanvas()
  const context = surface.element.getContext("2d") as CanvasRenderingContext2D
  surface.resize(800, 600, { x: 0, y: 0, width: 800, height: 600 })
  return { surface, context }
}

describe("CurrentSymbolCanvas", () => {
  beforeAll(() => registerBuiltinSymbolUtils())

  test("should be a canvas on the CAPTURE layer that lets pointers through", () => {
    const { surface } = setup()
    expect(surface.element.tagName).toBe("CANVAS")
    expect(surface.element.getAttribute("data-layer")).toBe("CAPTURE")
    expect(surface.element.style.pointerEvents).toBe("none")
  })

  /**
   * Swapped by hand, not with `spyOn(...).mockRestore()`: jest-canvas-mock's `getContext` is itself a
   * mock, and restoring a spy on it strips its implementation for every later test.
   */
  function withGetContext(
    replacement: (original: typeof HTMLCanvasElement.prototype.getContext) => jest.Mock,
    run: (mock: jest.Mock) => void
  ): void {
    const original = HTMLCanvasElement.prototype.getContext
    const mock = replacement(original)
    HTMLCanvasElement.prototype.getContext = mock
    try {
      run(mock)
    } finally {
      HTMLCanvasElement.prototype.getContext = original
    }
  }

  test("should ask for a low-latency context", () => {
    withGetContext(
      (original) =>
        jest.fn(function (this: HTMLCanvasElement, ...args: Parameters<typeof original>) {
          return original.apply(this, args)
        }),
      (getContext) => {
        new CurrentSymbolCanvas()
        expect(getContext).toHaveBeenCalledWith("2d", { desynchronized: true })
      }
    )
  })

  test("should size its pixels to the device and its box to the layer", () => {
    const ratio = window.devicePixelRatio
    window.devicePixelRatio = 2
    try {
      const surface = new CurrentSymbolCanvas()
      surface.resize(800, 600, { x: 0, y: 0, width: 800, height: 600 })
      expect(surface.element.width).toBe(1600)
      expect(surface.element.height).toBe(1200)
      expect(surface.element.style.width).toBe("800px")
      expect(surface.element.style.height).toBe("600px")
    } finally {
      window.devicePixelRatio = ratio
    }
  })

  test("should map the viewBox the way the SVG layer does, centred when the ratios differ", () => {
    const { surface, context } = setup()
    surface.resize(800, 600, { x: 100, y: 50, width: 200, height: 300 })
    const setTransform = jest.spyOn(context, "setTransform")

    surface.draw(writtenStroke(10))

    // meet: scale = min(800 / 200, 600 / 300) = 2, and the 400px left over is split on both sides
    expect(setTransform).toHaveBeenLastCalledWith(2, 0, 0, 2, 200 - 100 * 2, -50 * 2)
  })

  test("should fill a stroke's outline once, in its colour, its opacity on the element", () => {
    const { surface, context } = setup()
    // Read while filling: `draw` restores the context afterwards
    const colours: unknown[] = []
    const fill = jest.spyOn(context, "fill").mockImplementation(() => colours.push(context.fillStyle))

    surface.draw(writtenStroke(50))

    // One fill: separate fills left anti-aliasing seams where the pieces of the outline meet
    expect(fill).toHaveBeenCalledTimes(1)
    expect(fill.mock.calls[0][0]).toBeInstanceOf(Path2D)
    expect(new Set(colours)).toEqual(new Set(["#ff0000"]))
    expect(surface.element.style.opacity).toBe("0.5")
  })

  test("should clear what the previous frame drew before drawing", () => {
    const { surface, context } = setup()
    const clearRect = jest.spyOn(context, "clearRect")
    surface.draw(writtenStroke(5))
    expect(clearRect).toHaveBeenCalledWith(0, 0, surface.element.width, surface.element.height)
  })

  test("should stroke a shape at a width that does not grow with the zoom", () => {
    const { surface, context } = setup()
    surface.resize(800, 600, { x: 0, y: 0, width: 400, height: 300 })
    const painted: { width: number; colour: unknown }[] = []
    const stroke = jest
      .spyOn(context, "stroke")
      .mockImplementation(() => painted.push({ width: context.lineWidth, colour: context.strokeStyle }))
    const shape = ShapeUtil.createRectangleBetweenPoints(
      { x: 10, y: 10 },
      { x: 60, y: 40 },
      { width: 4, color: "#00ff00" }
    )

    surface.draw(shape)

    expect(stroke).toHaveBeenCalledTimes(1)
    // zoomed ×2, and the SVG path is `non-scaling-stroke`
    expect(painted).toEqual([{ width: 2, colour: "#00ff00" }])
  })

  test("should fill a shape that has a fill colour", () => {
    const { surface, context } = setup()
    const fill = jest.spyOn(context, "fill")
    surface.draw(ShapeUtil.createCircleBetweenPoints({ x: 10, y: 10 }, { x: 60, y: 40 }, { fill: "#0000ff" }))
    expect(fill).toHaveBeenCalledTimes(1)
  })

  test("should draw an arrow head at each decorated end of a line", () => {
    const { surface, context } = setup()
    const fill = jest.spyOn(context, "fill")
    const start = { x: 10, y: 10 }
    const end = { x: 60, y: 10 }

    surface.draw(EdgeUtil.createLine(start, end))
    expect(fill).not.toHaveBeenCalled()

    surface.draw(EdgeUtil.createLine(start, end, EdgeDecoration.Arrow, EdgeDecoration.Arrow))
    expect(fill).toHaveBeenCalledTimes(2)
  })

  test("should clear its pixels on clear()", () => {
    const { surface, context } = setup()
    surface.draw(writtenStroke(5))
    const clearRect = jest.spyOn(context, "clearRect")
    surface.clear()
    expect(clearRect).toHaveBeenCalledWith(0, 0, surface.element.width, surface.element.height)
  })

  test("should draw nothing, and not throw, where the browser gives no 2d context", () => {
    withGetContext(
      () => jest.fn(() => null),
      () => {
        const surface = new CurrentSymbolCanvas()
        surface.resize(800, 600, { x: 0, y: 0, width: 800, height: 600 })
        expect(() => surface.draw(writtenStroke(10))).not.toThrow()
        expect(() => surface.clear()).not.toThrow()
      }
    )
  })
})
