import type { TPartialDeep } from "@/core"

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
 * @group Client
 */
export async function getAvailableLanguageList(
  configuration: TPartialDeep<{
    server: TServerHTTPConfiguration
  }>,
  filter: TLanguageListFilter = {}
): Promise<{
  result: { [key: string]: string }
}> {
  assertServerConfig(configuration?.server, "Failed to get languages")
  const query = Object.fromEntries(
    Object.entries(filter).filter((entry): entry is [string, string] => entry[1] !== undefined)
  )
  return getJSON(configuration.server, "availableLanguageList", query)
}
