import type { TInkCanvasOptions, TInteractiveInkCanvasOptions } from "@/iink"
import {
  CanvasTool,
  DefaultInkCanvasConfiguration,
  DefaultInteractiveInkCanvasConfiguration,
  InkCanvas,
  InteractiveInkCanvas,
} from "@/iink"

type TListener = { target: EventTarget; type: string; listener: EventListenerOrEventListenerObject; capture: boolean }

const CYCLES = 10

/**
 * Every listener added and not removed yet, by `removeEventListener` or by aborting the signal it
 * was added with. Spies on `EventTarget.prototype`, so it sees every target: window, document,
 * elements, the client's sockets.
 */
function trackListeners() {
  // jsdom's two selector engines, one for `querySelector`, one for the style cascade, each put
  // their own listeners on the document the first time they run
  document.querySelector("*")
  getComputedStyle(document.body)
  const active = new Set<TListener>()
  const { addEventListener, removeEventListener } = EventTarget.prototype
  const captureOf = (options?: boolean | EventListenerOptions) =>
    typeof options === "boolean" ? options : !!options?.capture
  const find = (target: EventTarget, type: string, listener: EventListenerOrEventListenerObject, capture: boolean) =>
    [...active].find((l) => l.target === target && l.type === type && l.listener === listener && l.capture === capture)

  const addSpy = jest.spyOn(EventTarget.prototype, "addEventListener").mockImplementation(function (
    this: EventTarget,
    type,
    listener,
    options
  ) {
    addEventListener.call(this, type, listener, options)
    if (!listener) {
      return
    }
    const capture = captureOf(options)
    if (find(this, type, listener, capture)) {
      return
    }
    const entry = { target: this, type, listener, capture }
    active.add(entry)
    const signal = typeof options === "object" ? options.signal : undefined
    if (signal) {
      addEventListener.call(signal, "abort", () => active.delete(entry), { once: true })
    }
  })
  const removeSpy = jest.spyOn(EventTarget.prototype, "removeEventListener").mockImplementation(function (
    this: EventTarget,
    type,
    listener,
    options
  ) {
    removeEventListener.call(this, type, listener, options)
    if (!listener) {
      return
    }
    const entry = find(this, type, listener, captureOf(options))
    if (entry) {
      active.delete(entry)
    }
  })

  return {
    /** A leak is a listener left on window, on document or on a node still in the document. */
    leaks(): string[] {
      return [...active]
        .filter(
          ({ target }) => target === window || target === document || (target instanceof Node && target.isConnected)
        )
        .map(
          ({ target, type }) =>
            `${target === window ? "window" : target === document ? "document" : target instanceof Element ? target.nodeName : "node"}:${type}`
        )
    },
    restore() {
      addSpy.mockRestore()
      removeSpy.mockRestore()
    },
  }
}

type TLifecycleCanvas = {
  layers: { root: HTMLElement }
  initialize(): Promise<void>
  destroy(): Promise<void>
}

/** One life of a canvas: created, initialized, used, destroyed. */
async function runCycles<T extends TLifecycleCanvas>(create: (host: HTMLElement) => T, use: (canvas: T) => void) {
  const host = document.createElement("div")
  document.body.appendChild(host)
  const tracker = trackListeners()
  try {
    for (let i = 0; i < CYCLES; i++) {
      const canvas = create(host)
      await canvas.initialize()
      use(canvas)
      await canvas.destroy()
    }
    return { leaks: tracker.leaks(), hostChildren: host.childElementCount, timers: jest.getTimerCount() }
  } finally {
    tracker.restore()
    host.remove()
  }
}

type TCycleResult = Awaited<ReturnType<typeof runCycles>>

describe("Canvas listener lifecycle", () => {
  describe("INTERACTIVE_INK", () => {
    let result: TCycleResult
    beforeAll(async () => {
      jest.useFakeTimers()
      const options: TInteractiveInkCanvasOptions = {
        configuration: structuredClone(DefaultInteractiveInkCanvasConfiguration),
      }
      options.configuration!.server!.version = "3.0.0"
      result = await runCycles(
        (host) => {
          const canvas = new InteractiveInkCanvas(host, options)
          canvas.client.init = jest.fn(() => Promise.resolve())
          return canvas
        },
        (canvas: InteractiveInkCanvas) => {
          canvas.tool = CanvasTool.Erase
          canvas.tool = CanvasTool.Select
          canvas.selectAll()
          canvas.unselectAll()
          canvas.menu.show()
          canvas.tool = CanvasTool.Write
        }
      )
    })
    afterAll(() => {
      jest.clearAllTimers()
      jest.useRealTimers()
    })

    test("should leave no listener on window, document or an attached node", () => {
      expect(result.leaks).toEqual([])
    })
    test("should empty the host element", () => {
      expect(result.hostChildren).toBe(0)
    })
    test("should leave no timer", () => {
      expect(result.timers).toBe(0)
    })
  })

  describe("INK_V2", () => {
    let result: TCycleResult
    beforeAll(async () => {
      jest.useFakeTimers()
      const options: TInkCanvasOptions = { configuration: structuredClone(DefaultInkCanvasConfiguration) }
      // A known version: initialize() asks the server for nothing
      options.configuration!.server!.version = "3.0.0"
      result = await runCycles(
        (host) => new InkCanvas(host, options),
        (canvas: InkCanvas) => {
          canvas.tool = CanvasTool.Erase
          canvas.tool = CanvasTool.Write
        }
      )
    })
    afterAll(() => {
      jest.useRealTimers()
    })

    test("should leave no listener on window, document or an attached node", () => {
      expect(result.leaks).toEqual([])
    })
    test("should empty the host element", () => {
      expect(result.hostChildren).toBe(0)
    })
    test("should leave no timer", () => {
      expect(result.timers).toBe(0)
    })
  })
})
