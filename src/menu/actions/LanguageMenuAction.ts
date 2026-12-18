import type { TInteractiveInkCanvas } from "@/canvas"
import type { TLanguageGroup } from "@/client"
import { getAvailableLanguageList, groupLanguages } from "@/client"

import type { TMenuSubMenu } from "../items/SubMenuItem"
import { SubMenuItem } from "../items/SubMenuItem"
import type { TMenuTileSection } from "../items/TileGridMenuItem"
import { TileGridMenuItem } from "../items/TileGridMenuItem"

/**
 * @group Menu
 * @remarks Menu action Language - picks the recognition language among the ones the server offers, in a grid of
 * tiles: the multi-language entries with the languages they replace, then every other language
 */
export class LanguageMenuAction extends SubMenuItem {
  protected grid?: TileGridMenuItem

  constructor(canvas: TInteractiveInkCanvas, idPrefix = "ms-menu-action") {
    const config: TMenuSubMenu = {
      type: "submenu",
      id: `${idPrefix}-language`,
      label: canvas.i18n.t("menu.action.language"),
      menuTitle: canvas.i18n.t("menu.action.language"),
      position: "right-top",
      items: [],
    }
    super(config, canvas)
  }

  createElement(): HTMLDivElement {
    const wrapper = super.createElement()
    const t = this.canvas.i18n.t.bind(this.canvas.i18n)
    this.grid = new TileGridMenuItem(
      {
        type: "tilegrid",
        id: `${this.config.id}-input`,
        label: t("menu.action.language"),
        sections: [],
        initValue: this.canvas.configuration.recognition.lang,
        filterPlaceholder: t("menu.action.language.filter"),
        emptyText: t("menu.action.language.empty"),
        onChange: (value) => {
          this.logger.info(`${this.config.id}.change`)
          this.changeLanguage(value)
        },
      },
      this.canvas
    )
    this.subMenuWrapper?.appendChild(this.grid.getElement())
    this.subMenuItems.set(`${this.config.id}-input`, this.grid)
    this.subMenuContent?.classList.add("ms-menu-sheet")
    this.subMenuContent?.prepend(this.createCloseButton())
    this.loadLanguages()
    return wrapper
  }

  /** Puts the filter under the keyboard on opening, where a pointer is precise: on touch screens a virtual keyboard would hide the grid */
  toggle(): void {
    super.toggle()
    if (!this.subMenuContent?.classList.contains("open")) {
      return
    }
    this.fitSheet()
    if (window.matchMedia?.("(pointer: fine)").matches) {
      // After the pointerdown, which focuses the trigger
      setTimeout(() => this.grid?.focusFilter())
    }
  }

  /**
   * On small screens the panel covers the canvas: the page around it, such as a header, may stack above the
   * menus, so the panel takes the canvas bounds rather than the whole screen
   */
  protected fitSheet(): void {
    const rect = this.canvas.layers?.root.getBoundingClientRect()
    if (!rect || !this.subMenuContent) {
      return
    }
    const bounds = { top: rect.top, left: rect.left, width: rect.width, height: rect.height }
    Object.entries(bounds).forEach(([key, value]) =>
      this.subMenuContent!.style.setProperty(`--ms-sheet-${key}`, `${value}px`)
    )
  }

  /** Closes the panel when it covers the screen, on small screens: hidden otherwise */
  protected createCloseButton(): HTMLButtonElement {
    return this.dom.button({
      type: "button",
      className: ["ms-menu-sheet-close", "square"],
      label: "×",
      title: this.canvas.i18n.t("common.close"),
      onClick: () => this.close(),
    })
  }

  /**
   * Opens a session in `lang`; the canvas veils itself meanwhile and rebuilds the menus in that language once done.
   * When the server refused it, the grid comes back to the current language, the error already reported.
   */
  protected async changeLanguage(lang: string): Promise<void> {
    try {
      await this.canvas.updateRecognitionConfiguration({ lang })
    } catch (error) {
      this.logger.warn(`${this.config.id}.change`, error)
      this.update()
    }
  }

  /** Fills the grid with the languages the server offers on the offscreen endpoint */
  protected loadLanguages(): void {
    getAvailableLanguageList(this.canvas.configuration, { endpoint: "offscreen" })
      .then((list) => this.grid?.setSections(groupLanguages(list).map((group) => this.toSection(group))))
      // No list to pick from: the grid stays empty and recognition keeps its language
      .catch((error) => this.logger.error("getAvailableLanguageList", error))
  }

  protected toSection(group: TLanguageGroup): TMenuTileSection {
    const t = this.canvas.i18n.t.bind(this.canvas.i18n)
    return {
      id: group.id,
      title: t(`menu.action.language.${group.id}`),
      tiles: group.entries.map((entry) => ({
        value: entry.code,
        label: entry.label,
        hint: entry.code,
        details: entry.replaces.map((replaced) => replaced.label),
        wide: entry.replaces.length > 0,
      })),
    }
  }

  update(): void {
    this.grid?.setValue(this.canvas.configuration.recognition.lang)
    super.update()
  }
}
