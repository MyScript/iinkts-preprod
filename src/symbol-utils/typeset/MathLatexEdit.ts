/**
 * Partial erase of typeset math: from a glyph MathJax drew to the part of the formula it stands for,
 * and from the formula without some of its parts back to LaTeX.
 *
 * MathJax tags every node it draws with `data-mml-node` (its MathML kind) and `data-latex` (the
 * LaTeX it came from), which is all this works from: no MathJax import, so it stays out of the
 * MathJax chunk and runs on any drawing of a formula.
 */

const MML_NODE = "data-mml-node"
const TOKENS = new Set(["mi", "mn", "mo", "mtext", "ms"])
const ROWS = new Set(["math", "mrow", "TeXAtom", "mstyle", "mpadded", "inferredMrow"])
const SCRIPTS = new Set(["msub", "msup", "msubsup", "munder", "mover", "munderover"])

/** Large operators by the code point MathJax draws them with */
const LARGE_OPERATORS: Record<string, string> = {
  "222B": "\\int",
  "222C": "\\iint",
  "222D": "\\iiint",
  "222E": "\\oint",
  "2211": "\\sum",
  "220F": "\\prod",
  "2210": "\\coprod",
  "22C3": "\\bigcup",
  "22C2": "\\bigcap",
}

/** `\int \limits` leaves MathJax tagging the operator `\limits`, and its structure without `\int` */
const LIMITS_ONLY = /^\\(no)?limits\b/

const kindOf = (node: Element): string => node.getAttribute(MML_NODE) ?? ""
const rawLatexOf = (node: Element): string => node.getAttribute("data-latex") ?? ""

/** The operator a `\limits`-tagged node draws, read from its glyph's code point */
function drawnOperator(node: Element): string {
  const codePoint = node.querySelector("[data-c]")?.getAttribute("data-c") ?? ""
  return LARGE_OPERATORS[codePoint] ?? (codePoint ? String.fromCodePoint(parseInt(codePoint, 16)) : "")
}

const latexOf = (node: Element): string =>
  kindOf(node) === "mo" && LIMITS_ONLY.test(rawLatexOf(node)) ? drawnOperator(node) : rawLatexOf(node)

/** A node whose `data-latex` lost its operator to `\limits` cannot be copied: it is rebuilt */
const hasLostOperator = (node: Element): boolean =>
  [node, ...Array.from(node.querySelectorAll(`[${MML_NODE}]`))].some(
    (n) => kindOf(n) !== "mo" && LIMITS_ONLY.test(rawLatexOf(n))
  )

/** The MathML children of a node: the nearest `data-mml-node` descendants, in order */
function mmlChildren(node: Element): Element[] {
  return Array.from(node.children).flatMap((child) => (child.hasAttribute(MML_NODE) ? [child] : mmlChildren(child)))
}

const mmlParent = (node: Element): Element | null => node.parentElement?.closest(`[${MML_NODE}]`) ?? null

/**
 * @group SymbolUtils
 * @summary The part of a typeset formula a drawn primitive stands for, the one an eraser removes
 * @remarks A digit, letter or operator stands for itself; a fraction bar or a radical sign for the
 * whole fraction or root; a large operator carrying limits (`∫`, `∑`) for itself and its limits.
 * @param primitive - A `path`, `rect`, `use` or `text` MathJax drew
 */
export function mathUnitOf(primitive: Element): Element | undefined {
  const node = primitive.closest(`[${MML_NODE}]`)
  if (!node || kindOf(node) === "math") {
    return undefined
  }
  const parent = mmlParent(node)
  if (kindOf(node) === "mo" && parent && SCRIPTS.has(kindOf(parent)) && mmlChildren(parent)[0] === node) {
    return parent
  }
  return node
}

/**
 * @group SymbolUtils
 * @summary The parts of a typeset formula whose drawing is hit, each once, as {@link mathUnitOf} gives them
 * @param root - The formula's `[data-mml-node="math"]` node
 * @param isHit - Whether a drawn primitive is hit
 */
export function mathUnitsHitBy(root: Element, isHit: (primitive: SVGGraphicsElement) => boolean): Element[] {
  const units = Array.from(root.querySelectorAll<SVGGraphicsElement>("path, rect, use, text"))
    .filter(isHit)
    .map(mathUnitOf)
    .filter((unit): unit is Element => !!unit)
  return [...new Set(units)]
}

/**
 * @group SymbolUtils
 * @summary Where a node sits in its formula, to find it again once the formula is drawn again
 */
export function mathNodePath(node: Element): number[] {
  const path: number[] = []
  let current: Element = node
  while (kindOf(current) !== "math" && current.parentElement) {
    path.unshift(Array.from(current.parentElement.children).indexOf(current))
    current = current.parentElement
  }
  return path
}

/**
 * @group SymbolUtils
 * @summary The node at that path in a formula's math root, as {@link mathNodePath} gave it
 */
export function mathNodeAt(root: Element, path: number[]): Element | undefined {
  return path.reduce<Element | undefined>((node, index) => node?.children[index], root)
}

/** Joins LaTeX pieces, with a space only where a command would otherwise swallow the next letter */
function joinLatex(pieces: string[]): string {
  return pieces.reduce((joined, piece) => {
    const needsSpace = /\\[a-zA-Z]+$/.test(joined) && /^[a-zA-Z]/.test(piece)
    return joined + (needsSpace ? " " : "") + piece
  }, "")
}

/** A slot's content without the braces a template puts back around it */
const unbraced = (latex: string): string => (/^\{.*\}$/s.test(latex) ? latex.slice(1, -1) : latex)

/** `\int \limits ^{…}`: limits written on an operator, not an accent such as `\vec{v}` */
const isLimitsForm = (node: Element): boolean => /^\\[a-zA-Z]+\s*(\\(no)?limits\s*)?[\^_]/.test(rawLatexOf(node))

type TRebuild = (node: Element) => string

/** Templates for the structures rebuilt around what is left of them; the others go whole */
function rebuildStructure(node: Element, slots: string[]): string | undefined {
  const [a = "", b = "", c = ""] = slots.map(unbraced)
  switch (kindOf(node)) {
    case "mfrac":
      return `${latexOf(node).match(/^\\[a-z]*frac/)?.[0] ?? "\\frac"}{${a}}{${b}}`
    case "msqrt":
      return `\\sqrt{${joinLatex(slots)}}`
    case "mroot":
      return `\\sqrt[${b}]{${a}}`
    case "msub":
      return `${a}_{${b}}`
    case "msup":
      return `${a}^{${b}}`
    case "msubsup":
      return `${a}_{${b}}^{${c}}`
  }
  if (!isLimitsForm(node)) {
    return undefined
  }
  const limits = /\\nolimits/.test(rawLatexOf(node))
    ? "\\nolimits"
    : /\\limits/.test(rawLatexOf(node))
      ? "\\limits"
      : ""
  switch (kindOf(node)) {
    case "munder":
      return `${a}${limits}_{${b}}`
    case "mover":
      return `${a}${limits}^{${b}}`
    case "munderover":
      return `${a}${limits}_{${b}}^{${c}}`
  }
  return undefined
}

/** The LaTeX left once those parts are erased, and the structures that go whole with them */
function rebuildWithout(root: Element, erased: Element[]): { latex?: string; dropped: Element[] } {
  const removed = new Set(erased)
  const dropped: Element[] = []
  const isTouched = (node: Element): boolean => erased.some((e) => node === e || node.contains(e))
  let leavesLeft = 0
  const keep = (node: Element): string => {
    leavesLeft += Array.from(node.querySelectorAll(`[${MML_NODE}]`))
      .concat(node)
      .filter((n) => TOKENS.has(kindOf(n))).length
    return latexOf(node)
  }
  const rebuild: TRebuild = (node) => {
    if (removed.has(node)) {
      return ""
    }
    if (!isTouched(node) && !hasLostOperator(node)) {
      return keep(node)
    }
    const children = mmlChildren(node).map(rebuild)
    if (ROWS.has(kindOf(node))) {
      const row = joinLatex(children)
      return kindOf(node) === "TeXAtom" && latexOf(node).startsWith("{") ? `{${row}}` : row
    }
    const structure = rebuildStructure(node, children)
    if (structure === undefined && isTouched(node)) {
      dropped.push(node)
    }
    return structure ?? ""
  }
  const latex = rebuild(root)
  return { latex: leavesLeft ? latex : undefined, dropped }
}

/**
 * @group SymbolUtils
 * @summary The LaTeX of a typeset formula without the parts an eraser removed
 * @remarks Untouched parts keep the LaTeX they were written with. A fraction, root, script or
 * limits losing a leaf is rebuilt around what is left, its emptied slot kept empty; any other
 * structure (matrix, `cases`, accent) losing one goes whole.
 * @param root - The formula's `[data-mml-node="math"]` node
 * @param erased - The parts removed, as {@link mathUnitOf} gives them
 * @returns Undefined once no digit, letter or operator is left: the whole formula is erased
 */
export function rebuildMathLatex(root: Element, erased: Element[]): string | undefined {
  return rebuildWithout(root, erased).latex
}

/**
 * @group SymbolUtils
 * @summary The drawn nodes that disappear once those parts are erased, to show them before they go
 * @remarks The parts themselves, the structures {@link rebuildMathLatex} drops whole with them
 * (matrix, `cases`, accent), or the whole formula once nothing is left of it.
 * @param root - The formula's `[data-mml-node="math"]` node
 * @param erased - The parts removed, as {@link mathUnitOf} gives them
 */
export function mathNodesErasedWith(root: Element, erased: Element[]): Element[] {
  const { latex, dropped } = rebuildWithout(root, erased)
  if (latex === undefined) {
    return [root]
  }
  const gone = [...dropped, ...erased]
  return gone.filter((node) => !gone.some((other) => other !== node && other.contains(node)))
}
