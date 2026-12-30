import type { TSymbol } from "@/symbol"
import { isStroke, SymbolType } from "@/symbol"

/**
 * Anchors the copies of edges to the copies of their shapes. An anchor to a shape that was not
 * copied is dropped, and so are those of an edge stroke not converted yet: they name recognized
 * blocks, and the next synchronization sets them again.
 * Changes the copies in place; they must not be in the document yet.
 * @param copies - The copy of each symbol, by the id of the original
 * @group Model
 */
export function reanchorCopies(copies: ReadonlyMap<string, TSymbol>): void {
  copies.forEach((copy) => {
    if (copy.type !== SymbolType.Edge && !isStroke(copy)) {
      return
    }
    for (const end of ["startAnchor", "endAnchor"] as const) {
      const anchor = copy[end]
      const target = anchor && copies.get(anchor.symbolId)
      if (target) {
        anchor.symbolId = target.id
      } else {
        delete copy[end]
      }
    }
  })
}
