// @ts-check
/**
 * The lines a student wrote, read from the JIIX export.
 *
 * The server sends one `Math` element per written line (IIC-2096 spike), not one block whose
 * `expressions` would be the lines, and in no guaranteed order: the reading order comes from
 * the boxes.
 *
 * A side not written yet comes as an empty slot: `A =` before its result. A line written without
 * its left side, `= 24` under `A = 6 × 4`, goes on from the line above and reads `A = 24`.
 *
 * A line keeps the ids of its strokes: JIIX renames its elements when it regroups lines, the
 * strokes say which ink a line is.
 */

/**
 * @typedef {import("./evaluator.js").TBox} TBox
 * @typedef {import("./evaluator.js").TExpression} TExpression
 * @typedef {{ type: string, "full-id"?: string }} TJiixItem
 * @typedef {Omit<TExpression, "operands"> & { operands?: (TJiixExpression | null)[], items?: TJiixItem[] }} TJiixExpression
 * @typedef {{ type: string, id: string, label?: string, "bounding-box"?: TBox, expressions?: TJiixExpression[] }} TJiixElement
 * @typedef {{ elements?: TJiixElement[] }} TJiix
 * @typedef {{ id: string, label: string, box: TBox, strokes: string[], expression: TExpression }} TLine
 * @typedef {Omit<TLine, "expression"> & { expression: TJiixExpression }} TWrittenLine
 */

/**
 * Top to bottom; two lines whose tops are less than half a line apart sit on the same row and
 * read left to right.
 * @param {{ box: TBox }} a
 * @param {{ box: TBox }} b
 */
function readingOrder(a, b) {
  const sameRow = Math.abs(a.box.y - b.box.y) < Math.min(a.box.height, b.box.height) / 2
  return sameRow ? a.box.x - b.box.x : a.box.y - b.box.y
}

/**
 * A side left blank cannot be computed: the evaluator gets an expression it does not know.
 * @returns {TExpression}
 */
function missing() {
  return { type: "missing" }
}

/**
 * @param {TJiixExpression | null | undefined} expression
 * @returns {TExpression}
 */
function complete(expression) {
  if (!expression) return missing()
  const { operands, ...node } = expression
  return operands ? { ...node, operands: operands.map(complete) } : node
}

/**
 * @param {TJiixExpression} expression
 * @param {TExpression | undefined} above the line above, already read
 * @returns {TExpression}
 */
function continued(expression, above) {
  const [left, ...rest] = expression.operands ?? []
  if (expression.type !== "=" || left !== null || !above) return complete(expression)
  const aboveLeft = above.type === "=" ? above.operands?.[0] : above
  return { ...complete(expression), operands: [aboveLeft ?? missing(), ...rest.map(complete)] }
}

/**
 * @param {TJiixExpression | null | undefined} expression
 * @returns {string[]}
 */
function strokesOf(expression) {
  if (!expression) return []
  const own = (expression.items ?? []).flatMap((item) =>
    item.type === "stroke" && item["full-id"] ? [item["full-id"]] : []
  )
  return [...own, ...(expression.operands ?? []).flatMap(strokesOf)]
}

/**
 * @param {TJiixElement} element
 * @returns {TWrittenLine | undefined}
 */
function toLine(element) {
  const expression = element.expressions?.[0]
  const box = element["bounding-box"]
  if (element.type !== "Math" || !expression || !box) return undefined
  const strokes = strokesOf(expression).sort()
  return { id: element.id, label: element.label ?? "", box, strokes, expression }
}

/**
 * @param {TWrittenLine | undefined} line
 * @returns {line is TWrittenLine}
 */
function isLine(line) {
  return line !== undefined
}

/**
 * A line made only of strokes given ahead of time (a pre-drawn illustration), not written by hand.
 * @param {TWrittenLine} line
 * @param {ReadonlySet<string>} illustrationStrokeIds
 * @returns {boolean}
 */
function isIllustrationLine(line, illustrationStrokeIds) {
  return line.strokes.length > 0 && line.strokes.every((id) => illustrationStrokeIds.has(id))
}

/**
 * An illustration sits in its own column, read left of the student's work, but `readingOrder`
 * only looks at vertical position: one of its labels can fall, by height alone, between two lines
 * the student wrote, and get taken as the line above for continuation. Left out here, before the
 * sort, it cannot end up there.
 * @param {TJiix | undefined} jiix
 * @param {ReadonlySet<string>} [illustrationStrokeIds]
 * @returns {TLine[]}
 */
export function linesFromJiix(jiix, illustrationStrokeIds = new Set()) {
  const written = (jiix?.elements ?? [])
    .map(toLine)
    .filter(isLine)
    .filter((line) => !isIllustrationLine(line, illustrationStrokeIds))
    .sort(readingOrder)
  /** @type {TLine[]} */
  const lines = []
  written.forEach(({ expression, ...line }) =>
    lines.push({ ...line, expression: continued(expression, lines[lines.length - 1]?.expression) })
  )
  return lines
}
