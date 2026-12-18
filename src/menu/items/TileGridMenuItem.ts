import type { TInteractiveInkCanvas } from "@/canvas"

import type { TMenuItemBase } from "./BaseMenuItem"
import { BaseMenuItem } from "./BaseMenuItem"

/**
 * @group Menu
 * @remarks A choice of a {@link TileGridMenuItem}
 */
export type TMenuTile = {
  value: string
  label: string
  /** A second line under the label, such as a code */
  hint?: string
  /** What the choice covers, listed under the hint */
  details?: string[]
  /** A word in the corner of the tile */
  badge?: string
  /** Spans the whole row */
  wide?: boolean
}

/**
 * @group Menu
 * @remarks A titled group of tiles of a {@link TileGridMenuItem}
 */
export type TMenuTileSection = {
  id: string
  title?: string
  tiles: TMenuTile[]
}

/**
 * @group Menu
 * @remarks Configuration for a tile grid menu item: one value picked among tiles, grouped in sections, with a filter
 */
export type TMenuTileGrid = TMenuItemBase & {
  type: "tilegrid"
  sections: TMenuTileSection[]
  initValue?: string
  /** How many details a tile lists before telling how many are left, 6 by default */
  maxDetails?: number
  filterPlaceholder?: string
  /** Shown when the filter matches no tile */
  emptyText?: string
  onChange: (value: string, canvas: TInteractiveInkCanvas) => void
}

const DEFAULT_MAX_DETAILS = 6

/** Lower case without accents, so that "FRANCAIS" finds "Français" */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

/**
 * @group Menu
 * @remarks Class for tile grid menu items: a radio group of tiles, moved through with the arrows, filtered by typing.
 * Picking a tile, or Escape, sends `ms-menu-close` to the menu holding it.
 */
export class TileGridMenuItem extends BaseMenuItem<HTMLDivElement> {
  declare protected config: TMenuTileGrid
  protected currentValue?: string
  protected filterInput?: HTMLInputElement
  protected group?: HTMLDivElement
  protected emptyMessage?: HTMLParagraphElement

  constructor(config: TMenuTileGrid, canvas: TInteractiveInkCanvas) {
    super(config, canvas)
    this.currentValue = config.initValue
  }

  createElement(): HTMLDivElement {
    const wrapper = this.dom.div({ id: this.config.id, className: "ms-menu-tile-grid" })
    this.filterInput = this.dom.textInput({
      id: `${this.config.id}-filter`,
      placeholder: this.config.filterPlaceholder,
    })
    this.filterInput.classList.add("ms-menu-tile-filter")
    this.filterInput.addEventListener("input", () => this.applyFilter())
    this.group = this.dom.div({ className: "ms-menu-tile-group" })
    this.group.setAttribute("role", "radiogroup")
    this.group.setAttribute("aria-label", this.config.label ?? "")
    this.emptyMessage = this.dom.p({ className: "ms-menu-tile-empty", text: this.config.emptyText ?? "" })
    this.emptyMessage.hidden = true
    wrapper.append(this.filterInput, this.group, this.emptyMessage)
    wrapper.addEventListener("keydown", (event) => this.onKeydown(event))
    this.renderSections()
    return wrapper
  }

  /** Replaces the tiles, keeping the picked value and the filter */
  setSections(sections: TMenuTileSection[]): void {
    this.config.sections = sections
    this.renderSections()
  }

  getValue(): string | undefined {
    return this.currentValue
  }

  /** Checks the tile of `value`, without calling `onChange` */
  setValue(value: string): void {
    this.currentValue = value
    this.tiles().forEach((tile) => tile.setAttribute("aria-checked", String(tile.dataset.value === value)))
    this.updateTabStop()
  }

  focusFilter(): void {
    this.filterInput?.focus()
  }

  update(): void {
    this.updateDisabled()
    this.updateVisible()
  }

  protected renderSections(): void {
    if (!this.group) {
      return
    }
    this.group.replaceChildren(
      ...this.config.sections.map((section, index) => this.createSection(section, `${this.config.id}-${index}`))
    )
    this.setValue(this.currentValue ?? "")
    this.applyFilter()
  }

  protected createSection(section: TMenuTileSection, id: string): HTMLDivElement {
    const element = this.dom.div({ className: "ms-menu-tile-section" })
    element.dataset.section = section.id
    element.setAttribute("role", "group")
    if (section.title) {
      element.appendChild(
        this.dom.h3({ id: `${id}-title`, className: "ms-menu-tile-section-title", text: section.title })
      )
      element.setAttribute("aria-labelledby", `${id}-title`)
    }
    const grid = this.dom.div({ className: "ms-menu-tile-cells" })
    section.tiles.forEach((tile, index) => grid.appendChild(this.createTile(tile, `${id}-${index}`)))
    element.appendChild(grid)
    return element
  }

  protected createTile(tile: TMenuTile, id: string): HTMLButtonElement {
    const element = this.dom.button({
      id,
      type: "button",
      className: tile.wide ? ["ms-menu-tile", "wide"] : "ms-menu-tile",
    })
    element.dataset.value = tile.value
    element.dataset.search = normalize([tile.value, tile.label, tile.hint, ...(tile.details ?? [])].join(" "))
    element.setAttribute("role", "radio")
    element.append(this.dom.span({ id: `${id}-label`, className: "ms-menu-tile-label", text: tile.label }))
    element.setAttribute("aria-labelledby", `${id}-label`)
    const described = this.appendDescriptions(element, tile, id)
    if (described.length) {
      element.setAttribute("aria-describedby", described.join(" "))
    }
    element.addEventListener("click", () => this.pick(tile.value))
    return element
  }

  /** Appends the hint, details and badge of `tile`, returning the ids that describe it */
  protected appendDescriptions(element: HTMLButtonElement, tile: TMenuTile, id: string): string[] {
    const parts: [string, string | undefined][] = [
      ["hint", tile.hint],
      ["details", this.detailsText(tile.details)],
      ["badge", tile.badge],
    ]
    return parts
      .filter((part): part is [string, string] => !!part[1])
      .map(([kind, text]) => {
        element.append(this.dom.span({ id: `${id}-${kind}`, className: `ms-menu-tile-${kind}`, text }))
        return `${id}-${kind}`
      })
  }

  protected detailsText(details: string[] = []): string | undefined {
    if (!details.length) {
      return undefined
    }
    const max = this.config.maxDetails ?? DEFAULT_MAX_DETAILS
    const shown = details.slice(0, max).join(" · ")
    return details.length > max ? `${shown} +${details.length - max}` : shown
  }

  protected pick(value: string): void {
    this.setValue(value)
    this.config.onChange(value, this.canvas)
    this.element?.dispatchEvent(new CustomEvent("ms-menu-close", { bubbles: true }))
  }

  /** Shows the tiles matching the filter, hides the sections left empty */
  protected applyFilter(): void {
    const query = normalize(this.filterInput?.value.trim() ?? "")
    this.tiles().forEach((tile) => (tile.hidden = !(tile.dataset.search ?? "").includes(query)))
    this.group?.querySelectorAll<HTMLElement>(".ms-menu-tile-section").forEach((section) => {
      section.hidden = !section.querySelector(".ms-menu-tile:not([hidden])")
    })
    if (this.emptyMessage) {
      this.emptyMessage.hidden = this.shownTiles().length > 0
    }
    this.updateTabStop()
  }

  protected tiles(): HTMLElement[] {
    return Array.from(this.group?.querySelectorAll<HTMLElement>(".ms-menu-tile") ?? [])
  }

  protected shownTiles(): HTMLElement[] {
    return this.tiles().filter((tile) => !tile.hidden)
  }

  /** Only one tile is reached with Tab: the checked one, else the first shown */
  protected updateTabStop(): void {
    const shown = this.shownTiles()
    const stop = shown.find((tile) => tile.getAttribute("aria-checked") === "true") ?? shown[0]
    this.tiles().forEach((tile) => (tile.tabIndex = tile === stop ? 0 : -1))
  }

  protected onKeydown(event: KeyboardEvent): void {
    if (event.key === "Escape") {
      this.element?.dispatchEvent(new CustomEvent("ms-menu-close", { bubbles: true }))
      return
    }
    const target = event.target as HTMLElement
    if (target !== this.filterInput && (event.key === "Enter" || event.key === " ")) {
      // The button would click on its own too: picked once
      event.preventDefault()
      this.pick(target.dataset.value ?? "")
      return
    }
    const next = target === this.filterInput ? this.fromFilter(event.key) : this.fromTile(target, event.key)
    if (next) {
      event.preventDefault()
      next.focus()
    }
  }

  protected fromFilter(key: string): HTMLElement | undefined {
    return key === "ArrowDown" ? this.shownTiles().find((tile) => tile.tabIndex === 0) : undefined
  }

  protected fromTile(tile: HTMLElement, key: string): HTMLElement | undefined {
    const shown = this.shownTiles()
    const index = shown.indexOf(tile)
    switch (key) {
      case "ArrowRight":
        return shown[Math.min(index + 1, shown.length - 1)]
      case "ArrowLeft":
        return shown[Math.max(index - 1, 0)]
      case "ArrowDown":
      case "ArrowUp":
        return this.nearestInNextRow(tile, shown, key === "ArrowDown" ? 1 : -1)
      case "Home":
        return shown[0]
      case "End":
        return shown[shown.length - 1]
      default:
        return undefined
    }
  }

  /** The tile of the nearest row below (1) or above (-1) whose center is the closest to `tile`'s */
  protected nearestInNextRow(tile: HTMLElement, shown: HTMLElement[], direction: 1 | -1): HTMLElement | undefined {
    const from = tile.getBoundingClientRect()
    const center = (rect: DOMRect) => rect.left + rect.width / 2
    const candidates = shown
      .map((el) => ({ el, rect: el.getBoundingClientRect() }))
      .filter(({ rect }) => (rect.top - from.top) * direction > 0)
    if (!candidates.length) {
      return undefined
    }
    const rowTop =
      direction > 0
        ? Math.min(...candidates.map(({ rect }) => rect.top))
        : Math.max(...candidates.map(({ rect }) => rect.top))
    return candidates
      .filter(({ rect }) => rect.top === rowTop)
      .sort((a, b) => Math.abs(center(a.rect) - center(from)) - Math.abs(center(b.rect) - center(from)))[0].el
  }
}
