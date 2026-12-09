import type { TBox } from "@/core"
import { SVGBuilder, SVGRendererConst } from "@/renderer"

/**
 * @group Manager
 * @summary What a math check badge shows: the expression holds, does not, or the server could not decide
 */
export type TMathCheckVerdict = "true" | "false" | "undetermined"

const OVERLAY = "math-check"
const SIZE = 20
const OFFSET = 6

const MARKS: Record<TMathCheckVerdict, { text: string; color: string }> = {
  true: { text: "✓", color: "var(--ms-ink-success, #4caf50)" },
  false: { text: "✗", color: "var(--ms-ink-error, #f44336)" },
  undetermined: { text: "?", color: "var(--ms-ink-info, #2196f3)" },
}

/** Removes the check badge of a block, or every check badge without a block */
export function removeMathCheckBadges(layer: Element, blockId?: string): void {
  layer.querySelectorAll(`[data-overlay="${OVERLAY}"]`).forEach((badge) => {
    if (blockId === undefined || badge.getAttribute("data-block-id") === blockId) {
      badge.remove()
    }
  })
}

/**
 * Draws the check badge of a block on its right, vertically centered, in place of the previous one
 * @param onClick - Called when the badge is clicked; pressing the badge never starts a stroke
 */
export function drawMathCheckBadge(
  layer: Element,
  blockId: string,
  box: TBox,
  verdict: TMathCheckVerdict,
  tooltip: string,
  onClick: () => void
): void {
  removeMathCheckBadges(layer, blockId)
  const { text, color } = MARKS[verdict]
  const badge = SVGBuilder.createGroup({
    "data-overlay": OVERLAY,
    "data-block-id": blockId,
    "data-verdict": verdict,
    class: `ms-math-check-badge ms-math-check-badge-${verdict}`,
    transform: `translate(${box.x + box.width + OFFSET} ${box.y + box.height / 2 - SIZE / 2})`,
  })
  badge.appendChild(
    SVGBuilder.createCircle({ x: SIZE / 2, y: SIZE / 2 }, SIZE / 2, {
      style: `fill: ${color}; cursor: pointer; user-select: none; -webkit-user-select: none;`,
    })
  )
  badge.appendChild(
    SVGBuilder.createText({ x: SIZE / 2, y: SIZE / 2 + 5 }, text, {
      fill: "#ffffff",
      "font-size": "14",
      "font-weight": "bold",
      "text-anchor": "middle",
      style: SVGRendererConst.noSelection,
    })
  )
  const title = document.createElementNS("http://www.w3.org/2000/svg", "title")
  title.textContent = tooltip
  badge.appendChild(title)
  badge.addEventListener("pointerdown", (event) => event.stopPropagation())
  badge.addEventListener("click", (event) => {
    event.stopPropagation()
    onClick()
  })
  layer.appendChild(badge)
}
