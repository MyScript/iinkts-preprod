import type { TDraft, TPartialDeep } from "@/core"
import type { TStyle } from "@/style"
import type { TSymbol } from "@/symbol"

import type { InteractiveInkCanvas } from "./variants/InteractiveInkCanvas"

/**
 * What `updateSymbols(ids, patch)` changes on each symbol it names.
 * @group Canvas
 */
export type TSymbolPatch = {
  /** Merged into the symbol's style; a text hands it down to its chars */
  style?: TPartialDeep<TStyle>
  /** Applied to the chars of a text; any other symbol ignores it. `weight: "auto"` keeps each char's own weight */
  font?: { size?: number; weight?: "normal" | "bold" | "auto" }
}

/**
 * What `updateSymbols(ids, patch)` does to each symbol: an object patch, or a function that changes a
 * draft of the symbol at will.
 * @group Canvas
 */
export type TSymbolUpdate = TSymbolPatch | ((draft: TDraft<TSymbol>) => void)

/**
 * `penStyle` as both canvases expose it. Restated by hand because a mapped type such as `Omit` keeps
 * only the getter's type, while the setter takes a partial style that it merges into the current one.
 * @group Canvas
 */
export type TPenStyleAccessor = {
  get penStyle(): TStyle
  set penStyle(v: TPartialDeep<TStyle>)
}

/**
 * Public shape of {@link InteractiveInkCanvas}, derived from the class so it can never go stale.
 * Managers, menus and components depend on this type rather than on the class: it is structural, so a
 * plain object can stand in for the canvas in a test, and go-to-definition on a member still lands on
 * the class.
 * @group Canvas
 */
export type TInteractiveInkCanvas = Omit<InteractiveInkCanvas, "penStyle"> & TPenStyleAccessor
