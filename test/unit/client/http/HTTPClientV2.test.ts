import fetchMock from "jest-fetch-mock"

import type { THTTPClientV2Configuration, TPointer, TRecognitionTypeV2 } from "@/iink"
import { computeHmac, DefaultHTTPClientV2Configuration, DefaultPenStyle, HTTPClientV2, Model } from "@/iink"

import {
  HTTPClientV1DiagramConfiguration,
  HTTPClientV1MathConfiguration,
  HTTPClientV1RawContentConfiguration,
  HTTPClientV1TextConfiguration,
} from "../../__dataset__/configuration.dataset"

describe("HTTPClientV2.ts", () => {
  const height = 100,
    width = 100

  beforeAll(() => {
    fetchMock.enableMocks()
  })
  afterEach(() => {
    fetchMock.resetMocks()
  })

  test("should instanciate HTTPClientV2", () => {
    const rr = new HTTPClientV2(DefaultHTTPClientV2Configuration)
    expect(rr).toBeDefined()
  })

  test("should strip export.jiix.text.lines when the server version is below 3.2.0", async () => {
    const model = new Model(width, height)
    const p1: TPointer = { dt: 1, p: 1, x: 1, y: 1 }
    const p2: TPointer = { dt: 10, p: 1, x: 100, y: 1 }
    model.initCurrentStroke(p1, "pen", DefaultPenStyle)
    model.endCurrentStroke(p2)
    const newConf: THTTPClientV2Configuration = structuredClone(
      HTTPClientV1RawContentConfiguration as unknown as THTTPClientV2Configuration
    )
    newConf.recognition.type = "Raw Content"
    const rr = new HTTPClientV2(newConf)
    rr.configuration.recognition.export.jiix.text.lines = true

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[0][0] as Request
    const sentBody = await request.clone().json()
    expect(sentBody.configuration.export.jiix.text.lines).toBeUndefined()
  })

  test.each([
    { version: "4.5.4", eraser: { "erase-precisely": false } },
    { version: "4.6.0", eraser: { "erase-policy": "content" } },
  ])("should send the eraser of the configuration as server $version reads it", async ({ version, eraser }) => {
    const model = new Model(width, height)
    model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
    model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
    const newConf: THTTPClientV2Configuration = structuredClone(DefaultHTTPClientV2Configuration)
    newConf.server = { ...newConf.server, host: "eraser-test", applicationKey: "app", hmacKey: "hmac", version }
    newConf.recognition.type = "TEXT"
    newConf.recognition.text.eraser = { "erase-policy": "content" }
    const rr = new HTTPClientV2(newConf)

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[0][0] as Request
    const sentBody = await request.clone().json()
    expect(sentBody.configuration.text.eraser).toEqual(eraser)
  })

  describe("custom-sk", () => {
    const customSk = { type: "Enabled Subset" as const, content: "elo" }
    const sendWith = async (version: string, type: TRecognitionTypeV2) => {
      const model = new Model(width, height)
      model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
      model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
      const newConf: THTTPClientV2Configuration = structuredClone(DefaultHTTPClientV2Configuration)
      newConf.server = {
        ...newConf.server,
        host: "custom-sk-test",
        applicationKey: "app",
        hmacKey: "hmac",
        version,
      }
      newConf.recognition.type = type
      newConf.recognition.text.configuration = { "custom-sk": customSk }
      newConf.recognition.math["custom-sk"] = customSk
      const rr = new HTTPClientV2(newConf)
      rr["logger"].warn = jest.fn()
      await rr.send(model.symbols)
      const request = fetchMock.mock.calls[0][0] as Request
      return { rr, sentBody: await request.clone().json() }
    }

    test("should send the text custom-sk to a server from 4.6.0", async () => {
      const { rr, sentBody } = await sendWith("4.6.0", "TEXT")
      expect(sentBody.configuration.text.configuration["custom-sk"]).toEqual(customSk)
      expect(rr["logger"].warn).not.toHaveBeenCalled()
    })

    test("should send the math custom-sk to a server from 4.6.0", async () => {
      const { sentBody } = await sendWith("4.6.0", "MATH")
      expect(sentBody.configuration.math["custom-sk"]).toEqual(customSk)
    })

    test.each(["TEXT", "MATH"] as const)(
      "should leave the %s custom-sk out for a server below 4.6.0, and warn",
      async (type) => {
        const { rr, sentBody } = await sendWith("4.5.4", type)
        expect(JSON.stringify(sentBody)).not.toContain("custom-sk")
        expect(rr["logger"].warn).toHaveBeenCalledWith("adaptCustomSkToServer", expect.stringContaining("4.5.4"))
      }
    )
  })

  test.each([
    { version: "4.5.4", lang: "en_US" },
    { version: "4.6.0", lang: "mul_Latn" },
  ])("should send the Latin language as server $version reads it", async ({ version, lang }) => {
    const model = new Model(width, height)
    model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
    model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
    const newConf: THTTPClientV2Configuration = structuredClone(DefaultHTTPClientV2Configuration)
    newConf.server = { ...newConf.server, host: "lang-test", applicationKey: "app", hmacKey: "hmac", version }
    newConf.recognition.type = "Raw Content"
    newConf.recognition.lang = "mul_Latn"
    const rr = new HTTPClientV2(newConf)

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[0][0] as Request
    const sentBody = await request.clone().json()
    expect(sentBody.configuration.lang).toEqual(lang)
  })

  test("should send t0 and dt instead of t to a server from 4.6.0", async () => {
    const model = new Model(width, height)
    model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
    model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
    const newConf: THTTPClientV2Configuration = structuredClone(
      HTTPClientV1RawContentConfiguration as unknown as THTTPClientV2Configuration
    )
    newConf.recognition.type = "Raw Content"
    newConf.server.version = "4.6.0"
    const rr = new HTTPClientV2(newConf)

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[0][0] as Request
    const [sent] = (await request.clone().json()).strokes
    expect(sent.t).toBeUndefined()
    expect(sent.dt).toEqual([0, 9])
  })

  test("should ask the server version before writing the strokes when it is not known yet", async () => {
    const model = new Model(width, height)
    model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
    model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
    const newConf: THTTPClientV2Configuration = structuredClone(
      HTTPClientV1RawContentConfiguration as unknown as THTTPClientV2Configuration
    )
    newConf.recognition.type = "Raw Content"
    delete newConf.server.version
    fetchMock.mockResponseOnce(JSON.stringify({ version: "4.6.0", gitCommit: "", nativeVersion: "" }))
    const rr = new HTTPClientV2(newConf)

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[1][0] as Request
    const [sent] = (await request.clone().json()).strokes
    expect(sent.dt).toEqual([0, 9])
  })

  test("should sign the body it actually sends, after adapting the configuration to the server version", async () => {
    const model = new Model(width, height)
    model.initCurrentStroke({ dt: 1, p: 1, x: 1, y: 1 }, "pen", DefaultPenStyle)
    model.endCurrentStroke({ dt: 10, p: 1, x: 100, y: 1 })
    const newConf: THTTPClientV2Configuration = structuredClone(
      HTTPClientV1RawContentConfiguration as unknown as THTTPClientV2Configuration
    )
    newConf.recognition.type = "Raw Content"
    const rr = new HTTPClientV2(newConf)
    rr.configuration.recognition.export.jiix.text.lines = true

    await rr.send(model.symbols)

    const request = fetchMock.mock.calls[0][0] as Request
    const { applicationKey, hmacKey } = rr.configuration.server
    const expected = await computeHmac(await request.clone().text(), applicationKey, hmacKey)
    expect(request.headers.get("hmac")).toEqual(expected)
  })

  const testDatas: { type: TRecognitionTypeV2; config: THTTPClientV2Configuration }[] = [
    {
      type: "TEXT",
      config: HTTPClientV1TextConfiguration as unknown as THTTPClientV2Configuration,
    },
    {
      type: "SHAPE",
      config: HTTPClientV1DiagramConfiguration as unknown as THTTPClientV2Configuration,
    },
    {
      type: "MATH",
      config: HTTPClientV1MathConfiguration as unknown as THTTPClientV2Configuration,
    },
    {
      type: "Raw Content",
      config: HTTPClientV1RawContentConfiguration as unknown as THTTPClientV2Configuration,
    },
  ]

  testDatas.forEach(({ type, config }) => {
    test(`should send ${type}`, async () => {
      const model = new Model(width, height)
      const p1: TPointer = { dt: 1, p: 1, x: 1, y: 1 }
      const p2: TPointer = { dt: 10, p: 1, x: 100, y: 1 }
      model.initCurrentStroke(p1, "pen", DefaultPenStyle)
      model.endCurrentStroke(p2)
      const newConf: THTTPClientV2Configuration = structuredClone(config)
      newConf.recognition.type = type
      const rr = new HTTPClientV2(newConf)
      const newModel = await rr.send(model.symbols)

      let mimeTypes: string[]
      switch (type) {
        case "TEXT":
          mimeTypes = config.recognition.text.mimeTypes
          break
        case "SHAPE":
          mimeTypes = ["application/vnd.myscript.jiix"]
          break
        case "MATH":
          mimeTypes = config.recognition.math!.mimeTypes
          break
        case "Raw Content":
          mimeTypes = ["application/vnd.myscript.jiix"]
          break
        default:
          throw new Error("Invalid recognition type")
      }
      expect(fetchMock).toHaveBeenCalledTimes(mimeTypes.length)
      expect(newModel).toBeDefined()
    })
  })
})
