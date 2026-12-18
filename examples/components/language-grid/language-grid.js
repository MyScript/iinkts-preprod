// @ts-check
/**
 * A language picker for pages that have no iinkTS menu: a button showing the current language, opening a
 * panel with a filter and a grid of tiles, the multi-language entries first with the languages they
 * replace, then every other language. Under 600px the panel covers the screen.
 *
 * The library is not imported here: the caller hands over the sections `groupLanguages` sorted the
 * language list into, so that the classification stays the library's.
 */

/**
 * @typedef {{ code: string, label: string, replaces: { code: string, label: string }[] }} TLanguageEntry
 * @typedef {{ id: "composite" | "language", entries: TLanguageEntry[] }} TLanguageGroup
 */

const SECTION_TITLES = { composite: "Multi-language", language: "Languages" }
const MAX_DETAILS = 6

/** Lower case without accents, so that "FRANCAIS" finds "Français" @param {string} text */
const normalize = (text) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/**
 * @param {string} tag
 * @param {string} [className]
 * @param {string} [text]
 */
function el(tag, className, text) {
  const element = document.createElement(tag)
  if (className) element.className = className
  if (text) element.textContent = text
  return element
}

/** @param {string[]} labels */
function detailsText(labels) {
  const shown = labels.slice(0, MAX_DETAILS).join(" · ")
  return labels.length > MAX_DETAILS ? `${shown} +${labels.length - MAX_DETAILS}` : shown
}

/**
 * @param {TLanguageEntry} entry
 * @param {string} id
 */
function createTile(entry, id) {
  const tile = /** @type {HTMLButtonElement} */ (el("button", entry.replaces.length ? "lg-tile wide" : "lg-tile"))
  tile.type = "button"
  tile.setAttribute("role", "radio")
  tile.dataset.value = entry.code
  const details = entry.replaces.map((replaced) => replaced.label)
  tile.dataset.search = normalize([entry.code, entry.label, ...details].join(" "))
  const label = el("span", "lg-tile-label", entry.label)
  label.id = `${id}-label`
  tile.setAttribute("aria-labelledby", label.id)
  const described = [
    ["hint", entry.code],
    ["details", details.length ? detailsText(details) : ""],
  ].filter(([, text]) => text)
  tile.append(
    label,
    ...described.map(([kind, text]) => Object.assign(el("span", `lg-tile-${kind}`, text), { id: `${id}-${kind}` }))
  )
  tile.setAttribute("aria-describedby", described.map(([kind]) => `${id}-${kind}`).join(" "))
  return tile
}

/**
 * @param {TLanguageGroup} group
 * @param {string} id
 */
function createSection(group, id) {
  const section = el("div", "lg-section")
  section.dataset.section = group.id
  section.setAttribute("role", "group")
  const title = el("h3", "lg-section-title", SECTION_TITLES[group.id])
  title.id = `${id}-title`
  section.setAttribute("aria-labelledby", title.id)
  const cells = el("div", "lg-cells")
  group.entries.forEach((entry, index) => cells.appendChild(createTile(entry, `${id}-${index}`)))
  section.append(title, cells)
  return section
}

/**
 * The tile of the nearest row below (1) or above (-1) whose center is the closest to `tile`'s
 * @param {HTMLElement} tile
 * @param {HTMLElement[]} shown
 * @param {1 | -1} direction
 */
function nearestInNextRow(tile, shown, direction) {
  const from = tile.getBoundingClientRect()
  /** @param {DOMRect} rect */
  const center = (rect) => rect.left + rect.width / 2
  const candidates = shown
    .map((element) => ({ element, rect: element.getBoundingClientRect() }))
    .filter(({ rect }) => (rect.top - from.top) * direction > 0)
  if (!candidates.length) return undefined
  const tops = candidates.map(({ rect }) => rect.top)
  const rowTop = direction > 0 ? Math.min(...tops) : Math.max(...tops)
  return candidates
    .filter(({ rect }) => rect.top === rowTop)
    .sort((a, b) => Math.abs(center(a.rect) - center(from)) - Math.abs(center(b.rect) - center(from)))[0].element
}

/**
 * @param {{ id: string, groups: TLanguageGroup[], value?: string, onChange: (code: string) => void }} options
 * @returns {{ element: HTMLElement, setValue: (code: string) => void }}
 */
export function createLanguageGrid({ id, groups, value, onChange }) {
  const root = el("div", "lg-picker")
  root.id = id
  const trigger = /** @type {HTMLButtonElement} */ (el("button", "lg-trigger"))
  trigger.type = "button"
  trigger.setAttribute("aria-haspopup", "true")
  const panel = el("div", "lg-panel")
  panel.hidden = true
  const close = /** @type {HTMLButtonElement} */ (el("button", "lg-close", "×"))
  close.type = "button"
  close.title = "Close"
  const filter = /** @type {HTMLInputElement} */ (el("input", "lg-filter"))
  filter.placeholder = "Filter languages"
  const grid = el("div", "lg-grid")
  grid.setAttribute("role", "radiogroup")
  grid.setAttribute("aria-label", "Language")
  groups.forEach((group, index) => grid.appendChild(createSection(group, `${id}-${index}`)))
  const empty = el("p", "lg-empty", "No language found")
  panel.append(close, filter, grid, empty)
  root.append(trigger, panel)

  const tiles = () => Array.from(grid.querySelectorAll(".lg-tile")).map((tile) => /** @type {HTMLElement} */ (tile))
  const shown = () => tiles().filter((tile) => !tile.hidden)
  const label = (code) => groups.flatMap((group) => group.entries).find((entry) => entry.code === code)?.label ?? code

  const updateTabStop = () => {
    const stop = shown().find((tile) => tile.getAttribute("aria-checked") === "true") ?? shown()[0]
    tiles().forEach((tile) => (tile.tabIndex = tile === stop ? 0 : -1))
  }
  /** @param {string} code */
  const setValue = (code) => {
    value = code
    trigger.textContent = label(code)
    tiles().forEach((tile) => tile.setAttribute("aria-checked", String(tile.dataset.value === code)))
    updateTabStop()
  }
  const applyFilter = () => {
    const query = normalize(filter.value.trim())
    tiles().forEach((tile) => (tile.hidden = !(tile.dataset.search ?? "").includes(query)))
    grid.querySelectorAll(".lg-section").forEach((section) => {
      ;/** @type {HTMLElement} */ (section).hidden = !section.querySelector(".lg-tile:not([hidden])")
    })
    empty.hidden = shown().length > 0
    updateTabStop()
  }
  /**
   * Under the trigger, its right edge on the trigger's, kept on screen. Fixed, so that a scrolling container
   * around the trigger, such as a side panel, does not cut it; on small screens the CSS covers the screen.
   */
  const place = () => {
    panel.style.removeProperty("top")
    panel.style.removeProperty("left")
    panel.style.removeProperty("max-height")
    if (window.matchMedia("(max-width: 600px)").matches) return
    const anchor = trigger.getBoundingClientRect()
    const width = panel.getBoundingClientRect().width
    const left = Math.max(8, Math.min(anchor.right - width, window.innerWidth - width - 8))
    panel.style.top = `${anchor.bottom + 4}px`
    panel.style.left = `${left}px`
    panel.style.maxHeight = `${Math.max(200, window.innerHeight - anchor.bottom - 16)}px`
  }
  const toggle = (open = panel.hidden) => {
    panel.hidden = !open
    trigger.setAttribute("aria-expanded", String(open))
    if (open) place()
    if (open && window.matchMedia("(pointer: fine)").matches) filter.focus()
    if (!open) trigger.focus()
  }
  /** @param {string} code */
  const pick = (code) => {
    setValue(code)
    toggle(false)
    onChange(code)
  }

  trigger.addEventListener("click", () => toggle())
  close.addEventListener("click", () => toggle(false))
  filter.addEventListener("input", applyFilter)
  grid.addEventListener("click", (event) => {
    const tile = /** @type {HTMLElement} */ (event.target).closest(".lg-tile")
    if (tile instanceof HTMLElement && tile.dataset.value) pick(tile.dataset.value)
  })
  document.addEventListener("pointerdown", (event) => {
    if (!panel.hidden && !root.contains(/** @type {Node} */ (event.target))) toggle(false)
  })
  panel.addEventListener("keydown", (event) => {
    const target = /** @type {HTMLElement} */ (event.target)
    const list = shown()
    const index = list.indexOf(target)
    /** @type {HTMLElement | undefined} */
    let next
    if (event.key === "Escape") return toggle(false)
    if (target === filter) next = event.key === "ArrowDown" ? list.find((tile) => tile.tabIndex === 0) : undefined
    else if ((event.key === "Enter" || event.key === " ") && target.dataset.value) {
      event.preventDefault()
      return pick(target.dataset.value)
    } else if (event.key === "ArrowRight") next = list[Math.min(index + 1, list.length - 1)]
    else if (event.key === "ArrowLeft") next = list[Math.max(index - 1, 0)]
    else if (event.key === "ArrowDown" || event.key === "ArrowUp")
      next = nearestInNextRow(target, list, event.key === "ArrowDown" ? 1 : -1)
    else if (event.key === "Home") next = list[0]
    else if (event.key === "End") next = list[list.length - 1]
    if (next) {
      event.preventDefault()
      next.focus()
    }
  })

  setValue(value ?? "")
  applyFilter()
  return { element: root, setValue }
}
