import { getAvailableLanguageList, langForServer, LATIN_LANGUAGE } from "@/iink"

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
