import type { TMenuTileGrid, TMenuTileSection } from "@/iink"
import { TileGridMenuItem } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"

describe("TileGridMenuItem.ts", () => {
  afterEach(() => {
    document.body.innerHTML = ""
  })

  const sections: TMenuTileSection[] = [
    {
      id: "composite",
      title: "Multi-language",
      tiles: [
        {
          value: "mul_Latn",
          label: "Latin",
          hint: "mul_Latn",
          details: ["English", "Français", "Deutsch"],
          wide: true,
        },
      ],
    },
    {
      id: "language",
      title: "Languages",
      tiles: [
        { value: "zh_Hans", label: "中文 (简体)", hint: "zh_Hans" },
        { value: "es_ES", label: "Español", hint: "es_ES" },
      ],
    },
    {
      id: "legacy",
      title: "Legacy",
      tiles: [{ value: "fr_FR", label: "Français (France)", hint: "fr_FR", badge: "legacy" }],
    },
  ]

  const buildConfig = (overrides: Partial<TMenuTileGrid> = {}): TMenuTileGrid => ({
    type: "tilegrid",
    id: "grid",
    label: "Language",
    sections,
    initValue: "es_ES",
    onChange: jest.fn(),
    ...overrides,
  })

  const build = (overrides: Partial<TMenuTileGrid> = {}) => {
    const config = buildConfig(overrides)
    const item = new TileGridMenuItem(config, asCanvas(createCanvasMock()))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)
    const tile = (value: string) => wrapper.querySelector(`[data-value="${value}"]`) as HTMLElement
    const visibleTiles = () =>
      Array.from(wrapper.querySelectorAll<HTMLElement>("[role=radio]")).filter((el) => !el.closest("[hidden]"))
    const filter = wrapper.querySelector("input") as HTMLInputElement
    const typeFilter = (text: string) => {
      filter.value = text
      filter.dispatchEvent(new Event("input", { bubbles: true }))
    }
    const press = (target: HTMLElement, key: string) =>
      target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }))
    return { config, item, wrapper, tile, visibleTiles, filter, typeFilter, press }
  }

  describe("rendering", () => {
    test("should build one radio group with a titled group per section", () => {
      const { wrapper } = build()

      const group = wrapper.querySelector("[role=radiogroup]") as HTMLElement
      expect(group.getAttribute("aria-label")).toEqual("Language")
      const titles = Array.from(wrapper.querySelectorAll(".ms-menu-tile-section-title")).map((el) => el.textContent)
      expect(titles).toEqual(["Multi-language", "Languages", "Legacy"])
      expect(wrapper.querySelectorAll("[role=radio]")).toHaveLength(4)
    })

    test("should check the initial value, the only tile reached with Tab", () => {
      const { tile } = build()

      expect(tile("es_ES").getAttribute("aria-checked")).toEqual("true")
      expect(tile("es_ES").tabIndex).toEqual(0)
      expect(tile("zh_Hans").getAttribute("aria-checked")).toEqual("false")
      expect(tile("zh_Hans").tabIndex).toEqual(-1)
    })

    test("should make the first tile reachable with Tab when no tile is checked", () => {
      const { tile } = build({ initValue: undefined })

      expect(tile("mul_Latn").tabIndex).toEqual(0)
    })

    test("should show the label, the hint, the details and the badge of a tile", () => {
      const { tile } = build()

      expect(tile("mul_Latn").querySelector(".ms-menu-tile-label")?.textContent).toEqual("Latin")
      expect(tile("mul_Latn").querySelector(".ms-menu-tile-hint")?.textContent).toEqual("mul_Latn")
      expect(tile("mul_Latn").querySelector(".ms-menu-tile-details")?.textContent).toEqual(
        "English · Français · Deutsch"
      )
      expect(tile("mul_Latn").classList.contains("wide")).toBe(true)
      expect(tile("fr_FR").querySelector(".ms-menu-tile-badge")?.textContent).toEqual("legacy")
    })

    test("should cut the details past maxDetails, telling how many are left", () => {
      const { tile } = build({ maxDetails: 2 })

      expect(tile("mul_Latn").querySelector(".ms-menu-tile-details")?.textContent).toEqual("English · Français +1")
    })

    test("should name a tile by its label and describe it by its hint, details and badge", () => {
      const { tile, wrapper } = build()

      const label = wrapper.querySelector(`#${tile("fr_FR").getAttribute("aria-labelledby")}`)
      expect(label?.textContent).toEqual("Français (France)")
      const described = (tile("fr_FR").getAttribute("aria-describedby") ?? "")
        .split(" ")
        .map((id) => wrapper.querySelector(`#${id}`)?.textContent)
      expect(described).toEqual(["fr_FR", "legacy"])
    })

    test("should rebuild the tiles from setSections, keeping the checked value", () => {
      const { item, tile, wrapper } = build({ sections: [] })

      item.setSections(sections)

      expect(wrapper.querySelectorAll("[role=radio]")).toHaveLength(4)
      expect(tile("es_ES").getAttribute("aria-checked")).toEqual("true")
    })
  })

  describe("picking", () => {
    test("should call onChange, check the tile and ask its menu to close on click", () => {
      const { config, tile, wrapper } = build()
      const closed = jest.fn()
      wrapper.addEventListener("ms-menu-close", closed)

      tile("fr_FR").click()

      expect(config.onChange).toHaveBeenCalledWith("fr_FR", expect.anything())
      expect(tile("fr_FR").getAttribute("aria-checked")).toEqual("true")
      expect(tile("es_ES").getAttribute("aria-checked")).toEqual("false")
      expect(closed).toHaveBeenCalled()
    })

    test("should move the check mark with setValue, without calling onChange", () => {
      const { config, item, tile } = build()

      item.setValue("zh_Hans")

      expect(item.getValue()).toEqual("zh_Hans")
      expect(tile("zh_Hans").getAttribute("aria-checked")).toEqual("true")
      expect(tile("zh_Hans").tabIndex).toEqual(0)
      expect(config.onChange).not.toHaveBeenCalled()
    })
  })

  describe("filter", () => {
    test("should keep the tiles whose label, code or details match, ignoring case and accents", () => {
      const { typeFilter, visibleTiles } = build()

      typeFilter("FRANCAIS")

      expect(visibleTiles().map((el) => el.dataset.value)).toEqual(["mul_Latn", "fr_FR"])
    })

    test("should match the code", () => {
      const { typeFilter, visibleTiles } = build()

      typeFilter("es_")

      expect(visibleTiles().map((el) => el.dataset.value)).toEqual(["es_ES"])
    })

    test("should hide a section with no matching tile, title included", () => {
      const { typeFilter, wrapper } = build()

      typeFilter("es_")

      const shown = Array.from(wrapper.querySelectorAll<HTMLElement>(".ms-menu-tile-section"))
        .filter((section) => !section.hidden)
        .map((section) => section.dataset.section)
      expect(shown).toEqual(["language"])
    })

    test("should tell when nothing matches", () => {
      const { typeFilter, wrapper } = build()

      typeFilter("klingon")

      expect((wrapper.querySelector(".ms-menu-tile-empty") as HTMLElement).hidden).toBe(false)
    })

    test("should make the first shown tile reachable with Tab when the checked one is filtered out", () => {
      const { typeFilter, tile } = build()

      typeFilter("fran")

      expect(tile("mul_Latn").tabIndex).toEqual(0)
      expect(tile("es_ES").tabIndex).toEqual(-1)
    })
  })

  describe("keyboard", () => {
    /** Lays the tiles out as a grid: each tile at its own row and column */
    const layout = (wrapper: HTMLElement, cells: { [value: string]: [number, number] }) => {
      Object.entries(cells).forEach(([value, [row, column]]) => {
        const el = wrapper.querySelector(`[data-value="${value}"]`) as HTMLElement
        el.getBoundingClientRect = () => ({ top: row * 50, left: column * 100, width: 90, height: 40 }) as DOMRect
      })
    }

    test("should move the focus to the next and previous shown tile with the side arrows", () => {
      const { tile, press } = build()
      tile("zh_Hans").focus()

      press(tile("zh_Hans"), "ArrowRight")
      expect(document.activeElement).toBe(tile("es_ES"))

      press(tile("es_ES"), "ArrowLeft")
      press(tile("zh_Hans"), "ArrowLeft")
      expect(document.activeElement).toBe(tile("mul_Latn"))
    })

    test("should move the focus to the nearest tile of the row below or above with the vertical arrows", () => {
      const { tile, press, wrapper } = build()
      layout(wrapper, { mul_Latn: [0, 0], zh_Hans: [1, 0], es_ES: [1, 1], fr_FR: [2, 0] })
      tile("es_ES").focus()

      press(tile("es_ES"), "ArrowDown")
      expect(document.activeElement).toBe(tile("fr_FR"))

      press(tile("fr_FR"), "ArrowUp")
      expect(document.activeElement).toBe(tile("zh_Hans"))
    })

    test("should go to the first and last shown tile with Home and End", () => {
      const { tile, press } = build()
      tile("es_ES").focus()

      press(tile("es_ES"), "End")
      expect(document.activeElement).toBe(tile("fr_FR"))

      press(tile("fr_FR"), "Home")
      expect(document.activeElement).toBe(tile("mul_Latn"))
    })

    test("should pick the focused tile with Enter or Space", () => {
      const { config, tile, press } = build()

      press(tile("zh_Hans"), "Enter")
      press(tile("fr_FR"), " ")

      expect(config.onChange).toHaveBeenNthCalledWith(1, "zh_Hans", expect.anything())
      expect(config.onChange).toHaveBeenNthCalledWith(2, "fr_FR", expect.anything())
    })

    test("should ask its menu to close with Escape", () => {
      const { filter, press, wrapper } = build()
      const closed = jest.fn()
      wrapper.addEventListener("ms-menu-close", closed)

      press(filter, "Escape")

      expect(closed).toHaveBeenCalled()
    })

    test("should go from the filter to the tabbable tile with ArrowDown", () => {
      const { filter, press, tile } = build()

      press(filter, "ArrowDown")

      expect(document.activeElement).toBe(tile("es_ES"))
    })

    test("should focus the filter with focusFilter", () => {
      const { filter, item } = build()

      item.focusFilter()

      expect(document.activeElement).toBe(filter)
    })
  })
})
