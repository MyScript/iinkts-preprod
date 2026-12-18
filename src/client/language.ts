import type { TPartialDeep } from "@/core"
import { isVersionSuperiorOrEqual } from "@/core"

import { getJSON } from "./shared/getJSON"
import { assertServerConfig, type TServerHTTPConfiguration } from "./shared/ServerConfiguration"

/**
 * The server endpoint a language list is asked for: each accepts its own languages.
 * `offscreen` serves INTERACTIVE_INK, `document` INTERACTIVE_INK_SSR, `recognize` INK_V2 and `batch` INK_V1.
 * @group Client
 */
export type TLanguageEndpoint = "batch" | "recognize" | "document" | "offscreen"

/**
 * Narrows the language list to what an endpoint accepts, from server 4.6 on; older servers ignore it
 * and answer every language.
 * @group Client
 */
export type TLanguageListFilter = {
  endpoint?: TLanguageEndpoint
  /**
   * The server content type, such as `Text` or `Raw Content`: on `recognize`, the Seq2Seq-only
   * languages (`zh`, `mul_Latn`…) are listed for any content type but `Text`.
   */
  contentType?: string
}

/**
 * The languages a server offers, as {@link getAvailableLanguageList} answers them
 * @group Client
 */
export type TLanguageList = {
  /** Each language code with its label, in the language itself */
  result: { [code: string]: string }
  /**
   * The languages each multi-language entry (`mul_Latn`, `zh`, `zh_Hans`…) supports.
   * Only from servers that tell it, in no particular order; a code may be missing from `result`.
   */
  supports?: { [code: string]: string[] }
}

/**
 * @group Client
 */
export async function getAvailableLanguageList(
  configuration: TPartialDeep<{
    server: TServerHTTPConfiguration
  }>,
  filter: TLanguageListFilter = {}
): Promise<TLanguageList> {
  assertServerConfig(configuration?.server, "Failed to get languages")
  const query = Object.fromEntries(
    Object.entries(filter).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  const list = await getJSON<TLanguageList>(configuration.server, "availableLanguageList", query)
  return { ...list, result: seq2SeqChineseFirst(list.result) }
}

/**
 * A section of a language picker: the multi-language entries, or every other language
 * @group Client
 */
export type TLanguageGroupId = "composite" | "language"

/**
 * A language of a {@link TLanguageGroup}
 * @group Client
 */
export type TLanguageEntry = {
  code: string
  label: string
  /** The languages a multi-language entry replaces, empty for any other */
  replaces: { code: string; label: string }[]
}

/**
 * @group Client
 */
export type TLanguageGroup = {
  id: TLanguageGroupId
  entries: TLanguageEntry[]
}

/**
 * Sorts a language list into the sections of a picker: the multi-language entries, then every other
 * language, each in the list order. Empty sections are left out; without `supports` every language is
 * in the `language` section.
 * @group Client
 */
export function groupLanguages(list: TLanguageList): TLanguageGroup[] {
  const codes = Object.keys(list.result)
  const supports = Object.entries(list.supports ?? {}).filter(([code]) => code in list.result)
  const supported = new Map(supports.map(([code, replaced]) => [code, new Set(replaced)]))
  const entry = (code: string): TLanguageEntry => ({
    code,
    label: list.result[code],
    replaces: codes
      .filter((replaced) => supported.get(code)?.has(replaced))
      .map((replaced) => ({ code: replaced, label: list.result[replaced] })),
  })
  const groups: TLanguageGroup[] = [
    { id: "composite", entries: codes.filter((code) => supported.has(code)).map(entry) },
    { id: "language", entries: codes.filter((code) => !supported.has(code)).map(entry) },
  ]
  return groups.filter((group) => group.entries.length > 0)
}

/**
 * The Seq2Seq Chinese languages of server 4.6, listed first by {@link getAvailableLanguageList}
 * @group Client
 */
export const SEQ2SEQ_CHINESE_LANGUAGES = ["zh", "zh_Hans", "zh_Hant"]

/** The same languages, {@link SEQ2SEQ_CHINESE_LANGUAGES} first, the others in their order */
function seq2SeqChineseFirst(languages: { [key: string]: string }): { [key: string]: string } {
  const first = SEQ2SEQ_CHINESE_LANGUAGES.filter((code) => code in languages)
  const rest = Object.keys(languages).filter((code) => !SEQ2SEQ_CHINESE_LANGUAGES.includes(code))
  return Object.fromEntries([...first, ...rest].map((code) => [code, languages[code]]))
}

/**
 * The Latin script Seq2Seq language, default of the Raw Content recognition from server 4.6.0
 * @group Client
 */
export const LATIN_LANGUAGE = "mul_Latn"

/** What a server without the Seq2Seq resources recognizes in place of {@link LATIN_LANGUAGE} */
const LATIN_LANGUAGE_FALLBACK = "en_US"

const LATIN_LANGUAGE_SERVER_VERSION = "4.6.0"

/**
 * The language as a server of this version reads it: before 4.6.0, or for an unknown version,
 * {@link LATIN_LANGUAGE} does not exist and becomes `en_US`. Any other language is kept.
 * @group Client
 */
export function langForServer(lang: string, serverVersion: string | undefined): string {
  if (lang !== LATIN_LANGUAGE) {
    return lang
  }
  const hasLatin = !!serverVersion && isVersionSuperiorOrEqual(serverVersion, LATIN_LANGUAGE_SERVER_VERSION)
  return hasLatin ? lang : LATIN_LANGUAGE_FALLBACK
}
