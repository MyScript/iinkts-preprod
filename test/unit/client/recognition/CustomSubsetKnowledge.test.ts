import { dropCustomSkForServer, type TCustomSubsetKnowledge, type TTextConfConfiguration } from "@/iink"

describe("CustomSubsetKnowledge.ts", () => {
  const customSk: TCustomSubsetKnowledge = { type: "Enabled Subset", content: "elo" }

  test("should keep custom-sk for a server from 4.6.0", () => {
    const conf = { "custom-sk": customSk, customLexicon: ["hello"] }

    expect(dropCustomSkForServer([conf], "4.6.0")).toBe(false)
    expect(conf).toEqual({ "custom-sk": customSk, customLexicon: ["hello"] })
  })

  test("should drop custom-sk from every configuration for a server below 4.6.0, which ignores it", () => {
    const text = { "custom-sk": customSk, customLexicon: ["hello"] }
    const math = { "custom-sk": customSk }

    expect(dropCustomSkForServer([text, undefined, math], "4.5.4")).toBe(true)
    expect(text).toEqual({ customLexicon: ["hello"] })
    expect(math).toEqual({})
  })

  test("should drop nothing from configurations without custom-sk whatever the server", () => {
    const text: TTextConfConfiguration = { customLexicon: ["hello"] }

    expect(dropCustomSkForServer([text, undefined], "4.5.4")).toBe(false)
  })
})
