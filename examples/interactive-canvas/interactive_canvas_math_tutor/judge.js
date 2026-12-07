// @ts-check
/**
 * Turns the lines a student wrote into what the page shows: a mark per line, a hint on the first
 * wrong one, and whether the exercise is solved.
 *
 * A line is only judged once the student paused or pressed Check with it as it is now. Judging a
 * line while it is being written flashes a red mark on `2x =` before the right side exists, and
 * even a line that already reads as a final answer may not be: `x = 12` reads `x = 1` until the 2
 * is drawn. That holds for any line, not only the last one: the student may go back to an earlier
 * line, and writing below a line can change how the recognizer reads it.
 *
 * A reasoning that holds but stops before the result (`P = (4 + 6) × 2`) is not solved: its last
 * line keeps its check mark and asks for the calculation to be finished.
 */

import { checkLines, isReadable } from "../../assets/js/math/evaluator.js"
import { isSolved } from "./exercises.js"
import { diagnose, hintFor } from "./hints.js"
import { DOUBTFUL, UNFINISHED } from "./strings.js"

/**
 * @typedef {import("../../assets/js/math/evaluator.js").TExpression} TExpression
 * @typedef {import("../../assets/js/math/lines.js").TLine} TLine
 * @typedef {import("./exercises.js").TExercise} TExercise
 * @typedef {"correct" | "wrong" | "pending" | "unchecked" | "after-error"} TMarkStatus
 * @typedef {{ line: TLine, status: TMarkStatus, hint?: string }} TMark
 * @typedef {{ marks: TMark[], solved: boolean }} TJudgement
 */

/**
 * The recognizer reads a quickly written `A` or `P` as `a` or `p` now and then: in either case
 * the letter stands for the unknown the exercise asks for.
 * @param {TExpression} expression
 * @param {string} variable
 * @returns {TExpression}
 */
function spelledAs(expression, variable) {
  if (expression.type === "variable" && expression.label?.toLowerCase() === variable.toLowerCase()) {
    return { ...expression, label: variable }
  }
  const { operands } = expression
  return operands ? { ...expression, operands: operands.map((operand) => spelledAs(operand, variable)) } : expression
}

/**
 * The line gives the unknown asked for, `P = …`, whatever its right side.
 * @param {TExpression | undefined} expression
 * @param {string} variable
 */
function isAbout(expression, variable) {
  const left = expression?.type === "=" ? expression.operands?.[0] : undefined
  return left?.type === "variable" && left.label === variable
}

/**
 * The line holds a number or the unknown: it is maths the student works with. A tick (read `v`),
 * a pen tap (read `.`) or a lone sign is not, and gets no mark.
 * @param {TExpression} expression
 * @param {string} variable
 * @returns {boolean}
 */
function isWork(expression, variable) {
  if (expression.type === "number" || (expression.type === "variable" && expression.label === variable)) return true
  return (expression.operands ?? []).some((operand) => isWork(operand, variable))
}

/**
 * @param {TLine} line
 * @param {TMarkStatus} status
 * @param {string} [hint]
 * @returns {TMark}
 */
function markOf(line, status, hint) {
  return hint === undefined ? { line, status } : { line, status, hint }
}

/**
 * What a line is, ink and reading: it changes whenever the student writes in it or the
 * recognizer reads it differently.
 * @param {TLine} line
 */
export function lineKey(line) {
  return `${line.strokes.join(",")}|${line.label}`
}

/**
 * @param {TLine[]} lines in reading order
 * @param {TExercise} exercise
 * @param {{ settled: ReadonlySet<string> }} options `settled`: the `lineKey` of the lines as they
 *   were when the student last paused or pressed Check; any other line is still being written
 * @returns {TJudgement}
 */
export function judge(lines, exercise, { settled }) {
  const { variable } = exercise.answer
  const work = lines
    .map((line) => ({ line, expression: spelledAs(line.expression, variable) }))
    .filter(({ expression }) => isWork(expression, variable))
  const expressions = work.map(({ expression }) => expression)
  const check = checkLines(expressions, exercise.solution)
  const pending = work.map(({ line }) => !settled.has(lineKey(line)))
  let errorSeen = false
  const marks = work.map(({ line, expression }, index) => {
    if (errorSeen) return markOf(line, "after-error")
    if (pending[index]) return markOf(line, "pending")
    const { verdict } = check.verdicts[index]
    if (verdict === "unchecked") return markOf(line, verdict, isReadable(expression, [variable]) ? undefined : DOUBTFUL)
    if (verdict !== "wrong") return markOf(line, verdict)
    errorSeen = true
    const mistake = diagnose(expressions[index], expressions[index - 1], exercise.solution, exercise.traps)
    return markOf(line, "wrong", hintFor(mistake, exercise.hint))
  })
  const solved = !pending.includes(true) && isSolved(exercise, check)
  const last = marks[marks.length - 1]
  if (!solved && last?.status === "correct" && isAbout(expressions[expressions.length - 1], variable)) {
    marks[marks.length - 1] = markOf(last.line, "correct", UNFINISHED(variable))
  }
  return { marks, solved }
}
