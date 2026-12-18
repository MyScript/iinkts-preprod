import { isVersionSuperiorOrEqual } from "@/core"

/**
 * How the server reads `content`: `Enabled Subset` restricts recognition to the characters listed.
 * @group Client
 */
export type TCustomSubsetKnowledgeType = "Enabled Subset"

/**
 * A subset knowledge (SK) given inline, without uploading a resource to the server.
 * @example
 * ```ts
 * { type: "Enabled Subset", content: "0123456789" } // recognizes digits only
 * ```
 * @group Client
 */
export type TCustomSubsetKnowledge = {
  type: TCustomSubsetKnowledgeType
  /** The characters of the subset, one after another */
  content: string
}

/**
 * A recognition configuration that can hold an inline subset knowledge.
 * @group Client
 */
export type TCustomSubsetKnowledgeHolder = {
  /**
   * Filters the recognized characters through this subset knowledge.
   * @remarks Read by iink server 4.6+; it is not sent to an older server, which would ignore it.
   */
  "custom-sk"?: TCustomSubsetKnowledge
}

/**
 * Removes `custom-sk` from each configuration for a server older than 4.6.0, which ignores it without an error.
 * @returns whether one was removed, so that the caller can warn that the filter does not apply
 * @group Client
 */
export function dropCustomSkForServer(confs: (TCustomSubsetKnowledgeHolder | undefined)[], version: string): boolean {
  if (isVersionSuperiorOrEqual(version, "4.6.0")) {
    return false
  }
  const holders = confs.filter((conf): conf is TCustomSubsetKnowledgeHolder => !!conf?.["custom-sk"])
  holders.forEach((conf) => delete conf["custom-sk"])
  return holders.length > 0
}
