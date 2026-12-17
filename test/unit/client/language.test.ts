import { getAvailableLanguageList, groupLanguages, langForServer, LATIN_LANGUAGE } from "@/iink"

import { WebSocketSSRClientTextConfiguration } from "../__dataset__/configuration.dataset"

describe("language.ts", () => {
  global.fetch = jest.fn(() =>
    Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ result: { fr: "fr_FR" } }),
    })
  ) as jest.Mock

  test("should call fetch with good url", async () => {
    await getAvailableLanguageList(WebSocketSSRClientTextConfiguration)
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith(
      `${WebSocketSSRClientTextConfiguration?.server?.scheme}://${WebSocketSSRClientTextConfiguration?.server?.host}/api/v4.0/iink/availableLanguageList`
    )
  })

  test("should ask for the languages of an endpoint and a content type", async () => {
    ;(fetch as jest.Mock).mockClear()
    await getAvailableLanguageList(WebSocketSSRClientTextConfiguration, {
      endpoint: "recognize",
      contentType: "Raw Content",
    })
    expect(fetch).toHaveBeenCalledWith(
      `${WebSocketSSRClientTextConfiguration?.server?.scheme}://${WebSocketSSRClientTextConfiguration?.server?.host}/api/v4.0/iink/availableLanguageList?endpoint=recognize&contentType=Raw%20Content`
    )
  })

  test("should list the Seq2Seq Chinese languages first, the others in the server order", async () => {
    const result = {
      af_ZA: "Afrikaans",
      zh_CN: "中文 (中国)",
      zh_Hant: "中文 (繁体)",
      en_US: "English",
      zh: "中文",
      zh_Hans: "中文 (简体)",
    }
    ;(fetch as jest.Mock).mockImplementationOnce(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ result }) })
    )

    const languages = await getAvailableLanguageList(WebSocketSSRClientTextConfiguration)

    expect(Object.keys(languages.result)).toEqual(["zh", "zh_Hans", "zh_Hant", "af_ZA", "zh_CN", "en_US"])
    expect(languages.result.zh_Hans).toEqual("中文 (简体)")
  })

  test("should pass through the languages each multi-language entry replaces", async () => {
    const supports = { mul_Latn: ["en_US", "fr_FR"] }
    ;(fetch as jest.Mock).mockImplementationOnce(() =>
      Promise.resolve({ ok: true, json: () => Promise.resolve({ result: { mul_Latn: "Latin" }, supports }) })
    )

    const languages = await getAvailableLanguageList(WebSocketSSRClientTextConfiguration)

    expect(languages.supports).toEqual(supports)
  })

  test("should reject getAvailableLanguageList if no configuration", async () => {
    // @ts-ignore
    await expect(getAvailableLanguageList()).rejects.toThrow(
      "Failed to get languages: configuration.server.scheme & configuration.server.host are required!"
    )
  })

  test("should reject getAvailableLanguageList if configuration.server is empty", async () => {
    const conf = JSON.parse(JSON.stringify(WebSocketSSRClientTextConfiguration))
    delete conf?.server
    await expect(getAvailableLanguageList(conf)).rejects.toThrow(
      "Failed to get languages: configuration.server.scheme & configuration.server.host are required!"
    )
  })

  test("should reject getAvailableLanguageList if configuration.server.scheme is empty", async () => {
    const conf = JSON.parse(JSON.stringify(WebSocketSSRClientTextConfiguration))
    delete conf?.server?.scheme
    await expect(getAvailableLanguageList(conf)).rejects.toThrow(
      "Failed to get languages: configuration.server.scheme & configuration.server.host are required!"
    )
  })

  test("should reject getAvailableLanguageList if configuration.server.host empty", async () => {
    const conf = JSON.parse(JSON.stringify(WebSocketSSRClientTextConfiguration))
    delete conf?.server?.host
    await expect(getAvailableLanguageList(conf)).rejects.toThrow(
      "Failed to get languages: configuration.server.scheme & configuration.server.host are required!"
    )
  })

  test("should reject when the server answers with an error status", async () => {
    const fetchMock = global.fetch
    global.fetch = jest.fn(() =>
      Promise.resolve({ ok: false, status: 500, statusText: "Internal Server Error", json: jest.fn() })
    ) as jest.Mock
    await expect(getAvailableLanguageList(WebSocketSSRClientTextConfiguration)).rejects.toThrow(
      "500 Internal Server Error"
    )
    global.fetch = fetchMock
  })
})

describe("langForServer", () => {
  test("should keep the Latin language for a server from 4.6.0", () => {
    expect(langForServer(LATIN_LANGUAGE, "4.6.0")).toEqual("mul_Latn")
  })

  test("should send en_US instead of the Latin language to a server older than 4.6.0, which has no such resource", () => {
    expect(langForServer(LATIN_LANGUAGE, "4.5.4")).toEqual("en_US")
  })

  test("should keep any other language whatever the server", () => {
    expect(langForServer("fr_FR", "4.5.4")).toEqual("fr_FR")
  })
})

describe("groupLanguages", () => {
  const result = {
    zh: "中文",
    zh_Hans: "中文 (简体)",
    de_DE: "Deutsch",
    en_US: "English (United States)",
    mul_Latn: "Multiple latin script languages",
    fr_FR: "Français (France)",
    zh_CN: "中文 (中国)",
  }

  test("should list every language in one section when the server tells no replaced language", () => {
    const groups = groupLanguages({ result })

    expect(groups.map((group) => group.id)).toEqual(["language"])
    expect(groups[0].entries.map((entry) => entry.code)).toEqual(Object.keys(result))
    expect(groups[0].entries[0]).toEqual({ code: "zh", label: "中文", replaces: [] })
  })

  test("should put the multi-language entries first, then every other language, the ones they replace included", () => {
    const groups = groupLanguages({ result, supports: { mul_Latn: ["en_US", "fr_FR"], zh: ["zh_CN"] } })

    expect(groups.map((group) => group.id)).toEqual(["composite", "language"])
    expect(groups[0].entries.map((entry) => entry.code)).toEqual(["zh", "mul_Latn"])
    expect(groups[1].entries.map((entry) => entry.code)).toEqual(["zh_Hans", "de_DE", "en_US", "fr_FR", "zh_CN"])
  })

  test("should give each multi-language entry the labels of the languages it replaces", () => {
    const [composite] = groupLanguages({ result, supports: { mul_Latn: ["en_US", "fr_FR"] } })

    expect(composite.entries[0].replaces).toEqual([
      { code: "en_US", label: "English (United States)" },
      { code: "fr_FR", label: "Français (France)" },
    ])
  })

  test("should list the replaced languages in the language list order, whatever the server order", () => {
    const [composite] = groupLanguages({ result, supports: { mul_Latn: ["fr_FR", "de_DE", "en_US"] } })

    expect(composite.entries[0].replaces.map((replaced) => replaced.code)).toEqual(["de_DE", "en_US", "fr_FR"])
  })

  test("should make a multi-language entry of each script variant the server lists", () => {
    const groups = groupLanguages({ result, supports: { zh: ["zh_CN", "zh_TW"], zh_Hans: ["zh_CN"] } })

    expect(groups[0].entries.map((entry) => entry.code)).toEqual(["zh", "zh_Hans"])
    expect(groups[0].entries[1].replaces).toEqual([{ code: "zh_CN", label: "中文 (中国)" }])
    expect(groups[1].entries.map((entry) => entry.code)).toEqual(["de_DE", "en_US", "mul_Latn", "fr_FR", "zh_CN"])
  })

  test("should ignore the codes the language list does not offer", () => {
    const groups = groupLanguages({ result, supports: { mul_Latn: ["en_US", "it_IT"], ar: ["ar_EG"] } })

    expect(groups[0].entries.map((entry) => entry.code)).toEqual(["mul_Latn"])
    expect(groups[0].entries[0].replaces).toEqual([{ code: "en_US", label: "English (United States)" }])
  })

  test("should leave out the empty sections", () => {
    const groups = groupLanguages({
      result: { mul_Latn: "Latin" },
      supports: { mul_Latn: ["fr_FR"] },
    })

    expect(groups.map((group) => group.id)).toEqual(["composite"])
  })
})
