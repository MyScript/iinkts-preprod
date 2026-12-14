import { isVersionSuperiorOrEqual } from "@/core"

/**
 * What the eraser removes: `content` erases whole items (words, characters, shapes) it touches,
 * `precise` erases only the ink segments it touches.
 * @group Client
 */
export type TErasePolicy = "content" | "precise"

/**
 * @group Client
 */
export type TEraserConfiguration = {
  /**
   * What the eraser removes. Unset, the server uses `content`.
   * @remarks Read by iink server 4.6+; to an older server it is sent as `erase-precisely`.
   */
  "erase-policy"?: TErasePolicy
  /**
   * @deprecated Use `erase-policy` instead: `true` is `precise`, `false` is `content`.
   * Server 4.6+ still accepts it and ignores it when `erase-policy` is set.
   */
  "erase-precisely"?: boolean
}

/**
 * Sends no eraser option, so the server default (`content`) applies on every server version.
 * @group Client
 * @source
 */
export const DefaultEraserConfiguration: TEraserConfiguration = {}

/**
 * The eraser option as a server of the given version reads it. Below 4.6.0, a server ignores
 * `erase-policy` without an error, so it is written as `erase-precisely`, which those servers know.
 * @group Client
 */
export function eraserForServer(eraser: TEraserConfiguration, version: string): TEraserConfiguration {
  const { "erase-policy": policy, ...others } = eraser
  if (!policy || isVersionSuperiorOrEqual(version, "4.6.0")) {
    return eraser
  }
  return { ...others, "erase-precisely": policy === "precise" }
}
