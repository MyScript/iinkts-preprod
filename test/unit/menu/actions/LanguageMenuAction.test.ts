import fetchMock from "jest-fetch-mock"

import { LanguageMenuAction } from "@/iink"

import { asCanvas, createCanvasMock } from "../../__mocks__/createCanvasMock"

describe("LanguageMenuAction.ts", () => {
  beforeAll(() => {
    fetchMock.enableMocks()
  })

  afterEach(() => {
    document.body.innerHTML = ""
    fetchMock.resetMocks()
  })

  const flush = () => new Promise((resolve) => setTimeout(resolve, 0))
  const tile = (wrapper: HTMLElement, code: string) => wrapper.querySelector(`[data-value="${code}"]`) as HTMLElement
  const tileCodes = (wrapper: HTMLElement) =>
    Array.from(wrapper.querySelectorAll<HTMLElement>("[role=radio]")).map((el) => el.dataset.value)

  test("should build a labelled trigger and fill the language grid asynchronously", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: { en_US: "English", fr_FR: "French" } }))
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))

    const wrapper = item.getElement()
    await flush()

    expect(wrapper.querySelector("#ms-menu-action-language-trigger")?.textContent).toContain("Language")
    expect(tileCodes(wrapper)).toEqual(["en_US", "fr_FR"])
    expect(tile(wrapper, "fr_FR").querySelector(".ms-menu-tile-hint")?.textContent).toEqual("fr_FR")
  })

  test("should check the current language", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: { en_US: "English", fr_FR: "French" } }))
    const canvas = createCanvasMock()
    canvas.configuration.recognition.lang = "fr_FR"
    const wrapper = new LanguageMenuAction(asCanvas(canvas)).getElement()
    await flush()

    expect(tile(wrapper, "fr_FR").getAttribute("aria-checked")).toEqual("true")
  })

  test("should show the multi-language entries first with what they replace, then every other language without badge", async () => {
    fetchMock.mockResponseOnce(
      JSON.stringify({
        result: { en_US: "English", es_ES: "Español", mul_Latn: "Latin", fr_FR: "Français" },
        supports: { mul_Latn: ["en_US", "fr_FR"] },
      })
    )
    const wrapper = new LanguageMenuAction(asCanvas(createCanvasMock())).getElement()
    await flush()

    expect(tileCodes(wrapper)).toEqual(["mul_Latn", "en_US", "es_ES", "fr_FR"])
    const sections = Array.from(wrapper.querySelectorAll(".ms-menu-tile-section-title")).map((el) => el.textContent)
    expect(sections).toEqual(["Multi-language", "Languages"])
    expect(tile(wrapper, "mul_Latn").querySelector(".ms-menu-tile-details")?.textContent).toEqual("English · Français")
    expect(wrapper.querySelector(".ms-menu-tile-badge")).toBeNull()
  })

  test("should ask only for the languages the offscreen endpoint accepts", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: { en_US: "English" } }))
    const item = new LanguageMenuAction(asCanvas(createCanvasMock()))

    item.getElement()
    await flush()

    expect(fetchMock.mock.calls[0][0]).toMatch(/\/availableLanguageList\?endpoint=offscreen$/)
  })

  test("should leave the grid empty, not fail, when the language list cannot be fetched", async () => {
    fetchMock.mockResponseOnce("Service Unavailable", { status: 503 })
    const unhandled = jest.fn()
    process.on("unhandledRejection", unhandled)
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))

    const wrapper = item.getElement()
    await flush()

    process.off("unhandledRejection", unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(tileCodes(wrapper)).toHaveLength(0)
  })

  test("should update the recognition language and close the panel when a language is picked", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: { en_US: "English", fr_FR: "French" } }))
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)
    await flush()
    const content = wrapper.querySelector(".sub-menu-content") as HTMLDivElement
    content.classList.add("open")

    tile(wrapper, "fr_FR").click()

    expect(canvas.updateRecognitionConfiguration).toHaveBeenCalledWith({ lang: "fr_FR" })
    expect(content.classList.contains("open")).toBe(false)
  })

  test("should come back to the current language when the change fails", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: { en_US: "English", fr_FR: "French" } }))
    const canvas = createCanvasMock()
    canvas.configuration.recognition.lang = "en_US"
    canvas.updateRecognitionConfiguration = jest.fn(() => Promise.reject(new Error("refused")))
    const unhandled = jest.fn()
    process.on("unhandledRejection", unhandled)
    const item = new LanguageMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    await flush()

    tile(wrapper, "fr_FR").click()
    await flush()

    process.off("unhandledRejection", unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(tile(wrapper, "en_US").getAttribute("aria-checked")).toEqual("true")
    expect(tile(wrapper, "fr_FR").getAttribute("aria-checked")).toEqual("false")
  })

  test("should close the panel from its close button, shown on small screens", async () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: {} }))
    const wrapper = new LanguageMenuAction(asCanvas(createCanvasMock())).getElement()
    document.body.appendChild(wrapper)
    const content = wrapper.querySelector(".sub-menu-content") as HTMLDivElement
    content.classList.add("open")

    ;(wrapper.querySelector(".ms-menu-sheet-close") as HTMLButtonElement).click()

    expect(content.classList.contains("open")).toBe(false)
  })

  test("should toggle the language panel open on trigger pointerdown", () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: {} }))
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)
    const trigger = wrapper.querySelector("#ms-menu-action-language-trigger") as HTMLButtonElement
    const content = wrapper.querySelector(".sub-menu-content") as HTMLDivElement

    trigger.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(content.classList.contains("open")).toBe(true)

    trigger.dispatchEvent(new Event("pointerdown", { bubbles: true }))
    expect(content.classList.contains("open")).toBe(false)
  })

  test("should close the panel on outside pointerdown", () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: {} }))
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)
    const content = wrapper.querySelector(".sub-menu-content") as HTMLDivElement
    content.classList.add("open")

    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))

    expect(content.classList.contains("open")).toBe(false)
  })

  test("should not throw and remove the element on destroy()", () => {
    fetchMock.mockResponseOnce(JSON.stringify({ result: {} }))
    const canvas = createCanvasMock()
    const item = new LanguageMenuAction(asCanvas(canvas))
    const wrapper = item.getElement()
    document.body.appendChild(wrapper)

    item.destroy()

    expect(document.body.contains(wrapper)).toBe(false)
    expect(() => document.body.dispatchEvent(new Event("pointerdown", { bubbles: true }))).not.toThrow()
  })
})
