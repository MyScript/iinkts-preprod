import type { TInteractiveInkCanvas } from "@/canvas"
import type { TBox } from "@/core"
import { DOMFactory, RafCoalescer } from "@/dom"
import { SvgElementRole } from "@/renderer"
/**
 * @group Components
 */
export type TMinimapOptions = {
  width?: number
  height?: number
}

const SVG_NS = "http://www.w3.org/2000/svg"

/**
 * Minimap component showing a scaled-down overview of the canvas.
 * Click or drag to navigate the canvas viewport.
 * @group Components
 */
export class Minimap {
  static readonly DEFAULT_WIDTH = 200
  static readonly DEFAULT_HEIGHT = 150

  #canvas: TInteractiveInkCanvas
  #width: number
  #height: number
  #container: HTMLDivElement
  #contentSvg: SVGSVGElement
  #contentGroup: SVGGElement
  #viewportRect: SVGRectElement
  #docBounds: {
    x: number
    y: number
    width: number
    height: number
  } = { x: 0, y: 0, width: 1, height: 1 }
  #isDragging = false
  #observer: MutationObserver
  #syncCoalescer = new RafCoalescer()
  /** The copy of each element of the main layer, so that a change only copies what it touched */
  #copies = new Map<Element, Element>()
  #symbolsBoundsCache?: { version: number; box: TBox }

  /**
   * What the renderer writes onto a symbol's element in place instead of replacing it: the matrix of
   * a move, and the locked / selected / deleting classes. Compared on each sync rather than observed:
   * a drag writes the matrix of every moved symbol on every frame, and observing those writes made
   * each one queue a mutation record — ~12ms a frame on a 4 419-stroke selection, minimap hidden or
   * not. Unobserved, a move shows in the minimap with the next change, as it always has.
   */
  static readonly #MIRRORED_ATTRIBUTES = ["transform", "class"]

  constructor(canvas: TInteractiveInkCanvas, options?: TMinimapOptions) {
    this.#canvas = canvas
    this.#width = options?.width ?? Minimap.DEFAULT_WIDTH
    this.#height = options?.height ?? Minimap.DEFAULT_HEIGHT
    this.#container = this.#createContainer()
    this.#contentSvg = this.#createContentSvg()
    this.#contentGroup = this.#createContentGroup()
    this.#viewportRect = this.#createViewportRect()
    this.#assembleDom()
    this.#observer = this.#createObserver()
    this.#bindPointerEvents()
  }

  #createContainer(): HTMLDivElement {
    return DOMFactory.div({
      className: "ms-minimap",
      style: `width:${this.#width}px;height:${this.#height}px;`,
    })
  }

  #createContentSvg(): SVGSVGElement {
    const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement
    svg.setAttribute("width", "100%")
    svg.setAttribute("height", "100%")
    svg.setAttribute("preserveAspectRatio", "none")
    return svg
  }

  #createContentGroup(): SVGGElement {
    const g = document.createElementNS(SVG_NS, "g") as SVGGElement
    g.setAttribute("pointer-events", "none")
    return g
  }

  #createViewportRect(): SVGRectElement {
    const rect = document.createElementNS(SVG_NS, "rect") as SVGRectElement
    rect.setAttribute("fill", "rgba(0, 100, 255, 0.08)")
    rect.setAttribute("stroke", "#0064ff")
    rect.setAttribute("stroke-width", "2")
    rect.setAttribute("vector-effect", "non-scaling-stroke")
    rect.setAttribute("pointer-events", "none")
    return rect
  }

  #assembleDom(): void {
    this.#contentSvg.appendChild(this.#contentGroup)
    this.#contentSvg.appendChild(this.#viewportRect)
    this.#container.appendChild(this.#contentSvg)
  }

  #createObserver(): MutationObserver {
    const observer = new MutationObserver(() => this.#scheduleSync())
    observer.observe(this.#layer(), {
      attributes: true,
      attributeFilter: ["viewBox"],
      childList: true,
    })
    return observer
  }

  #layer(): SVGElement {
    return this.#canvas.renderer.getRenderingContext()
  }

  #scheduleSync(): void {
    this.#syncCoalescer.schedule(() => this.#sync())
  }

  #bindPointerEvents(): void {
    this.#container.addEventListener("pointerdown", this.#handlePointerDown)
    this.#container.addEventListener("pointermove", this.#handlePointerMove)
    this.#container.addEventListener("pointerup", this.#handlePointerUp)
    this.#container.addEventListener("pointercancel", this.#handlePointerUp)
  }

  /**
   * The symbols' bounds, measured again only once the content changed. Every frame of a pan syncs
   * the minimap for its viewport, and measuring all the symbols cost ~1 ms a frame on 4419 strokes.
   */
  #symbolsBounds(): TBox {
    const version = this.#canvas.model.version
    if (!this.#symbolsBoundsCache || this.#symbolsBoundsCache.version !== version) {
      this.#symbolsBoundsCache = { version, box: this.#canvas.getSymbolsBounds(this.#canvas.model.symbols, 100) }
    }
    return this.#symbolsBoundsCache.box
  }

  #computeDocBounds(): {
    x: number
    y: number
    width: number
    height: number
  } {
    const rb = this.#canvas.renderer.getBounds()
    const symbols = this.#canvas.model.symbols
    if (!symbols.length) {
      return rb
    }

    const sb = this.#symbolsBounds()
    const x = Math.min(rb.x, sb.x)
    const y = Math.min(rb.y, sb.y)
    return {
      x,
      y,
      width: Math.max(rb.x + rb.width, sb.x + sb.width) - x,
      height: Math.max(rb.y + rb.height, sb.y + sb.height) - y,
    }
  }

  #stripIds(node: Node): void {
    if (node.nodeType === Node.ELEMENT_NODE) {
      ;(node as Element).removeAttribute("id")
      node.childNodes.forEach((child) => this.#stripIds(child))
    }
  }

  /**
   * Brings the copy up to date instead of cloning the whole layer again: a stroke used to re-create
   * every visible symbol's copy, ~700 elements on a large page — work for the page, and for every
   * extension watching the DOM, which pays for each added node (1Password froze the next stroke for
   * 1.5s scanning a large document). Untouched copies now stay where they are.
   */
  #syncContent(): void {
    const sources = this.#copiedSources()
    this.#dropCopiesNotIn(new Set(sources))
    sources.forEach((source, index) => {
      const copy = this.#copies.get(source)
      if (copy) {
        this.#mirror(source, copy)
      }
      this.#place(copy ?? this.#makeCopy(source), index)
    })
  }

  #dropCopiesNotIn(sources: Set<Element>): void {
    this.#copies.forEach((copy, source) => {
      if (!sources.has(source)) {
        copy.remove()
        this.#copies.delete(source)
      }
    })
  }

  #place(copy: Element, index: number): void {
    const current = this.#contentGroup.children[index] ?? null
    if (current !== copy) {
      this.#contentGroup.insertBefore(copy, current)
    }
  }

  #copiedSources(): Element[] {
    return (
      Array.from(this.#layer().children)
        // A refused-change padlock is gone from the canvas within a second, while this copy would keep
        // it until the next change
        .filter((el) => el.tagName.toLowerCase() !== "defs" && el.getAttribute("role") !== SvgElementRole.Lock)
    )
  }

  #makeCopy(source: Element): Element {
    const copy = source.cloneNode(true) as Element
    this.#stripIds(copy)
    this.#copies.set(source, copy)
    return copy
  }

  #mirror(source: Element, copy: Element): void {
    Minimap.#MIRRORED_ATTRIBUTES.forEach((name) => {
      const value = source.getAttribute(name)
      if (value === copy.getAttribute(name)) {
        return
      }
      if (value === null) {
        copy.removeAttribute(name)
      } else {
        copy.setAttribute(name, value)
      }
    })
  }

  #syncViewport(): void {
    const vb = this.#canvas.renderer.getViewBox()
    this.#viewportRect.setAttribute("x", String(vb.x))
    this.#viewportRect.setAttribute("y", String(vb.y))
    this.#viewportRect.setAttribute("width", String(vb.width))
    this.#viewportRect.setAttribute("height", String(vb.height))
  }

  #sync(): void {
    this.#docBounds = this.#computeDocBounds()
    const { x, y, width, height } = this.#docBounds
    this.#contentSvg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`)
    this.#syncContent()
    this.#syncViewport()
  }

  #minimapToDoc(mx: number, my: number): { x: number; y: number } {
    const { x, y, width, height } = this.#docBounds
    return {
      x: x + (mx / this.#width) * width,
      y: y + (my / this.#height) * height,
    }
  }

  #getPointerRelative(event: PointerEvent): {
    x: number
    y: number
  } {
    const rect = this.#container.getBoundingClientRect()
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    }
  }

  #centerViewOn(docX: number, docY: number): void {
    const vb = this.#canvas.renderer.getViewBox()
    this.#canvas.renderer.setViewBox(docX - vb.width / 2, docY - vb.height / 2, vb.width, vb.height)
  }

  #handlePointerDown = (event: PointerEvent): void => {
    this.#isDragging = true
    if (this.#container.setPointerCapture) {
      this.#container.setPointerCapture(event.pointerId)
    }
    const pos = this.#getPointerRelative(event)
    const doc = this.#minimapToDoc(pos.x, pos.y)
    this.#centerViewOn(doc.x, doc.y)
  }

  #handlePointerMove = (event: PointerEvent): void => {
    if (!this.#isDragging) {
      return
    }
    const pos = this.#getPointerRelative(event)
    const doc = this.#minimapToDoc(pos.x, pos.y)
    this.#centerViewOn(doc.x, doc.y)
  }

  #handlePointerUp = (): void => {
    this.#isDragging = false
  }

  /**
   * Returns the minimap DOM element to insert into the page.
   */
  getElement(): HTMLDivElement {
    return this.#container
  }

  /**
   * Appends the minimap to the given element and syncs the initial state.
   */
  attach(element: HTMLElement): void {
    element.appendChild(this.#container)
    this.#sync()
  }

  /**
   * Removes the minimap from its parent without cleaning up observers.
   */
  detach(): void {
    this.#container.remove()
  }

  /**
   * Disconnects the observer, removes event listeners, and removes the minimap from the DOM.
   */
  destroy(): void {
    this.#syncCoalescer.cancel()
    this.#observer.disconnect()
    this.#container.removeEventListener("pointerdown", this.#handlePointerDown)
    this.#container.removeEventListener("pointermove", this.#handlePointerMove)
    this.#container.removeEventListener("pointerup", this.#handlePointerUp)
    this.#container.removeEventListener("pointercancel", this.#handlePointerUp)
    this.#container.remove()
  }
}
