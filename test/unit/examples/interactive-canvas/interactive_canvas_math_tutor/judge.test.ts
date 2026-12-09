import type { TExpression } from "../../../../../examples/assets/js/math/evaluator.js"
import { DEMO_EXERCISES } from "../../../../../examples/interactive-canvas/interactive_canvas_math_tutor/demo-exercises.js"
import { measureExercise } from "../../../../../examples/interactive-canvas/interactive_canvas_math_tutor/exercises.js"
import {
  answerWritten,
  judge,
  lineKey,
} from "../../../../../examples/interactive-canvas/interactive_canvas_math_tutor/judge.js"
import {
  DOUBTFUL,
  HINTS,
  UNFINISHED,
} from "../../../../../examples/interactive-canvas/interactive_canvas_math_tutor/strings.js"
import { add, eq, missing, mul, num, pi, sqrt, sup, twoXPlusThreeEqualsSeven, v } from "../../assets/js/math/fixtures"

describe("interactive_canvas_math_tutor/judge", () => {
  const exercise = DEMO_EXERCISES.flatMap((e) => (e.kind === "equation" && e.tex === "2x + 3 = 7" ? [e] : []))[0]
  const toLines = (...expressions: TExpression[]) =>
    expressions.map((expression, index) => ({
      id: `line-${index}`,
      label: "",
      box: { x: 0, y: index * 15, width: 40, height: 10 },
      strokes: [`stroke-${index}`],
      expression,
    }))
  type TLines = ReturnType<typeof toLines>
  const settledOf = (lines: TLines) => new Set(lines.map(lineKey))
  /** `finished: false` = the student is still writing the last line, the others were settled at the last pause */
  const judgeLines = (lines: TLines, exercise: Parameters<typeof judge>[1], { finished }: { finished: boolean }) =>
    judge(lines, exercise, { settled: settledOf(finished ? lines : lines.slice(0, -1)) })
  const statuses = (result: ReturnType<typeof judge>) => result.marks.map((mark) => mark.status)

  const twoXEqualsFour = eq(mul(num(2), v("x")), num(4))
  const twoXEqualsTen = eq(mul(num(2), v("x")), num(10))

  test("should wait before judging a last line still being written", () => {
    const result = judgeLines(toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen), exercise, { finished: false })
    expect(statuses(result)).toEqual(["correct", "pending"])
    expect(result.solved).toBe(false)
  })

  test("should judge the last line once the student is done", () => {
    const result = judgeLines(toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen), exercise, { finished: true })
    expect(statuses(result)).toEqual(["correct", "wrong"])
  })

  describe("line being written", () => {
    // A line counts as written once the pen rested: any other one may still change, wherever it is
    const settledLines = toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen, eq(v("x"), num(2)))
    const settled = settledOf(settledLines)

    test("should wait on an earlier line the student went back to", () => {
      const edited = { ...settledLines[1], strokes: ["stroke-1", "stroke-new"], expression: twoXEqualsFour }
      const result = judge([settledLines[0], edited, settledLines[2]], exercise, { settled })
      expect(statuses(result)).toEqual(["correct", "pending", "correct"])
      expect(result.solved).toBe(false)
    })

    test("should wait on a line read again differently, its ink unchanged", () => {
      // Writing below a line can change how the recognizer reads it: its mark waits for the pause
      const reread = { ...settledLines[1], label: "2x=4", expression: twoXEqualsFour }
      expect(statuses(judge([settledLines[0], reread, settledLines[2]], exercise, { settled }))).toEqual([
        "correct",
        "pending",
        "correct",
      ])
    })

    test("should not let a line waiting count as the first wrong one", () => {
      const lines = toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen, eq(v("x"), num(5)))
      const result = judge(lines, exercise, { settled: settledOf([lines[0], lines[2]]) })
      expect(statuses(result)).toEqual(["correct", "pending", "wrong"])
    })
  })

  test("should wait on a final answer too, its digits may not all be written yet", () => {
    // `x = 12` reads `x = 1` until the 2 is drawn: judging it then flashed a wrong mark
    const lines = toLines(twoXPlusThreeEqualsSeven, twoXEqualsFour, eq(v("x"), num(2)))
    const writing = judgeLines(lines, exercise, { finished: false })
    expect(statuses(writing)).toEqual(["correct", "correct", "pending"])
    expect(writing.solved).toBe(false)

    const done = judgeLines(lines, exercise, { finished: true })
    expect(statuses(done)).toEqual(["correct", "correct", "correct"])
    expect(done.solved).toBe(true)
  })

  test("should explain the first wrong line and leave the next ones unmarked", () => {
    const result = judgeLines(toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen, eq(v("x"), num(5))), exercise, {
      finished: true,
    })
    expect(statuses(result)).toEqual(["correct", "wrong", "after-error"])
    expect(result.marks[1].hint).toBe(HINTS.sign)
    expect(result.marks[0].hint).toBeUndefined()
    expect(result.marks[2].hint).toBeUndefined()
    expect(result.solved).toBe(false)
  })

  test("should fall back on the exercise hint when the mistake is not a typical one", () => {
    const result = judgeLines(toLines(eq(mul(num(2), v("x")), num(57))), exercise, { finished: true })
    expect(result.marks[0].hint).toBe(exercise.hint)
  })

  test("should leave a line it cannot read unchecked", () => {
    const result = judgeLines(toLines(add(num(1), num(2)), twoXEqualsFour), exercise, { finished: false })
    expect(statuses(result)).toEqual(["unchecked", "pending"])
  })

  test("should leave a line with a side left blank unchecked", () => {
    // `x =` paused before its result: the server sends the empty side, it used to stop the judging
    const result = judgeLines(toLines(twoXPlusThreeEqualsSeven, eq(v("x"), missing)), exercise, { finished: true })
    expect(statuses(result)).toEqual(["correct", "unchecked"])
    expect(result.solved).toBe(false)
  })

  test("should not be solved without any line", () => {
    expect(judgeLines([], exercise, { finished: true })).toEqual({ marks: [], solved: false })
  })

  describe("marks that are no maths", () => {
    // What the recognizer makes of them, on preprod: a tick `v`, a pen tap `.`, a lone `=` with no sides
    const tick = v("v")
    const tap = { type: "symbol", label: "." }
    const lonelyEquals = eq(missing, missing)

    test("should give no mark to a tick, a tap or a lone sign", () => {
      const lines = toLines(twoXPlusThreeEqualsSeven, tick, tap, lonelyEquals)
      expect(judgeLines(lines, exercise, { finished: true }).marks.map((mark) => mark.line.id)).toEqual(["line-0"])
    })

    test("should solve the exercise with the student's own tick after the answer", () => {
      const result = judgeLines(toLines(twoXPlusThreeEqualsSeven, twoXEqualsFour, eq(v("x"), num(2)), tick), exercise, {
        finished: true,
      })
      expect(statuses(result)).toEqual(["correct", "correct", "correct"])
      expect(result.solved).toBe(true)
    })

    test("should keep the unknown alone, it starts a line", () => {
      expect(statuses(judgeLines(toLines(v("x")), exercise, { finished: true }))).toEqual(["unchecked"])
    })
  })

  describe("check at the end", () => {
    // Marks show only on the lines the student asked to check: Check, or a pause on the answer
    const lines = toLines(twoXPlusThreeEqualsSeven, twoXEqualsTen, eq(v("x"), num(5)))
    const settled = settledOf(lines)

    test("should keep quiet on lines not checked yet, and not call the exercise solved", () => {
      const solvedLines = toLines(twoXPlusThreeEqualsSeven, twoXEqualsFour, eq(v("x"), num(2)))
      const result = judge(solvedLines, exercise, { settled: settledOf(solvedLines), revealed: new Set() })
      expect(statuses(result)).toEqual(["quiet", "quiet", "quiet"])
      expect(result.marks.map((mark) => mark.hint)).toEqual([undefined, undefined, undefined])
      expect(result.solved).toBe(false)
    })

    test("should mark the lines once checked, as when checking as you go", () => {
      const result = judge(lines, exercise, { settled, revealed: settled })
      expect(result).toEqual(judge(lines, exercise, { settled }))
      expect(statuses(result)).toEqual(["correct", "wrong", "after-error"])
    })

    test("should keep quiet on a line written after the check", () => {
      const result = judge(lines, exercise, { settled, revealed: settledOf(lines.slice(0, 2)) })
      expect(statuses(result)).toEqual(["correct", "wrong", "quiet"])
    })
  })

  describe("answerWritten", () => {
    test("should see the unknown given a value on the last line of work", () => {
      expect(answerWritten(toLines(twoXPlusThreeEqualsSeven, eq(v("x"), num(2))), exercise)).toBe(true)
      expect(answerWritten(toLines(eq(v("X"), num(9)), v("v")), exercise)).toBe(true)
    })

    test("should not see an answer in a step, an unfinished line or another letter", () => {
      expect(answerWritten(toLines(twoXPlusThreeEqualsSeven, twoXEqualsFour), exercise)).toBe(false)
      expect(answerWritten(toLines(eq(v("x"), missing)), exercise)).toBe(false)
      expect(answerWritten(toLines(eq(v("y"), num(2))), exercise)).toBe(false)
      expect(answerWritten([], exercise)).toBe(false)
    })
  })

  describe("doubtful read", () => {
    test("should ask about a line read with what it cannot be, never mark it wrong", () => {
      // A wobbly `=` comes back `≈`; another letter than the unknown is a misread
      const wobbly = judgeLines(toLines({ type: "≈", operands: [v("x"), num(2)] }), exercise, { finished: true })
      expect(wobbly.marks[0]).toMatchObject({ status: "unchecked", hint: DOUBTFUL })
      const letter = judgeLines(toLines(eq(v("x"), add(num(1), v("z")))), exercise, { finished: true })
      expect(letter.marks[0]).toMatchObject({ status: "unchecked", hint: DOUBTFUL })
    })

    test("should not ask about a line that is only unfinished", () => {
      const lines = toLines(twoXPlusThreeEqualsSeven, eq(v("x"), missing), add(num(1), num(2)))
      expect(judgeLines(lines, exercise, { finished: true }).marks.map((mark) => mark.hint)).toEqual([
        undefined,
        undefined,
        undefined,
      ])
    })
  })

  describe("unfinished result", () => {
    const rectangle = measureExercise("r", { type: "rectangle", width: 6, height: 4 }, "perimeter")
    const formula = eq(v("P"), mul(add(num(6), num(4)), num(2)))

    test("should keep the check mark on a line that holds, and ask for the result", () => {
      const result = judgeLines(toLines(formula), rectangle, { finished: true })
      expect(result.marks[0]).toMatchObject({ status: "correct", hint: UNFINISHED("P") })
      expect(result.solved).toBe(false)
    })

    test("should not ask while the line is still being written", () => {
      expect(judgeLines(toLines(formula), rectangle, { finished: false }).marks[0].hint).toBeUndefined()
    })

    test("should drop the request once the result is written", () => {
      const result = judgeLines(toLines(formula, eq(v("P"), num(20))), rectangle, { finished: true })
      expect(result.marks.map((mark) => mark.hint)).toEqual([undefined, undefined])
      expect(result.solved).toBe(true)
    })

    test("should not ask on a line about something else", () => {
      // An intermediate step of an equation is not an unfinished answer
      expect(judgeLines(toLines(twoXPlusThreeEqualsSeven), exercise, { finished: true }).marks[0].hint).toBeUndefined()
    })
  })

  describe("unknown read in the other case", () => {
    // The recognizer reads a quickly written `A` or `P` as `a` or `p` now and then
    const perimeter = measureExercise("p", { type: "rectangle", width: 6, height: 4 }, "perimeter")
    const area = measureExercise("a", { type: "rectangle", width: 6, height: 4 }, "area")

    test("should solve the exercise whatever the case of its unknown", () => {
      expect(judgeLines(toLines(eq(v("p"), num(20))), perimeter, { finished: true }).solved).toBe(true)
      expect(
        judgeLines(toLines(eq(v("a"), mul(num(6), num(4))), eq(v("a"), num(24))), area, { finished: true })
      ).toMatchObject({
        solved: true,
        marks: [{ status: "correct" }, { status: "correct" }],
      })
      expect(
        judgeLines(toLines(twoXPlusThreeEqualsSeven, eq(v("X"), num(2))), exercise, { finished: true }).solved
      ).toBe(true)
    })

    test("should still check the line and spot its mistake", () => {
      expect(statuses(judgeLines(toLines(eq(v("a"), num(25))), area, { finished: true }))).toEqual(["wrong"])
    })

    test("should ask for the result, naming the unknown as the exercise does", () => {
      const result = judgeLines(toLines(eq(v("p"), mul(add(num(6), num(4)), num(2)))), perimeter, { finished: true })
      expect(result.marks[0]).toMatchObject({ status: "correct", hint: UNFINISHED("P") })
    })
  })

  describe("typical mistakes of a shape", () => {
    const hintOf = (
      shape: Parameters<typeof measureExercise>[1],
      quantity: "perimeter" | "area" | "hypotenuse",
      written: TExpression
    ) => judgeLines(toLines(written), measureExercise("m", shape, quantity), { finished: true }).marks[0].hint
    const rectangle = { type: "rectangle", width: 3, height: 4 } as const

    test("should spot a perimeter that counts each side once, or that is the area", () => {
      // `P = 3 + 4` is wrong already: the line is checked with P = 14
      expect(hintOf(rectangle, "perimeter", eq(v("P"), add(num(3), num(4))))).toBe(HINTS["half-perimeter"])
      expect(hintOf(rectangle, "perimeter", eq(v("P"), num(12)))).toBe(HINTS.area)
    })

    test("should spot an area that is the perimeter", () => {
      expect(hintOf(rectangle, "area", eq(v("A"), num(14)))).toBe(HINTS["perimeter-for-area"])
    })

    test("should spot a doubled side for a squared one", () => {
      expect(hintOf({ type: "square", side: 5 }, "area", eq(v("A"), num(10)))).toBe(HINTS.square)
    })

    test("should spot a triangle area not halved, and a perimeter missing the hypotenuse", () => {
      const triangle: Parameters<typeof measureExercise>[1] = { type: "right-triangle", legs: [3, 4] }
      expect(hintOf(triangle, "area", eq(v("A"), num(12)))).toBe(HINTS["triangle-half"])
      expect(hintOf(triangle, "perimeter", eq(v("P"), num(7)))).toBe(HINTS["missing-side"])
    })

    test("should spot a circumference computed with the radius instead of the diameter", () => {
      expect(hintOf({ type: "circle", radius: 3 }, "perimeter", eq(v("P"), mul(num(3), pi)))).toBe(
        HINTS["radius-for-diameter"]
      )
    })

    test("should spot a hypotenuse that is just the sum of the two legs", () => {
      const triangle: Parameters<typeof measureExercise>[1] = { type: "right-triangle", legs: [3, 4] }
      expect(hintOf(triangle, "hypotenuse", eq(v("c"), num(7)))).toBe(HINTS["legs-sum"])
    })
  })

  describe("Pythagoras, any way of writing it", () => {
    // Geometry 3 also knows the legs by name (a = 3, b = 4): the formula can be checked written
    // with them, half-substituted, or straight with the numbers off the figure — every one holds.
    const triangle = measureExercise("t", { type: "right-triangle", legs: [3, 4] }, "hypotenuse")

    test("should accept the formula written with the legs' letters", () => {
      const formula = eq(sup(v("c"), num(2)), add(sup(v("a"), num(2)), sup(v("b"), num(2))))
      expect(statuses(judgeLines(toLines(formula), triangle, { finished: true }))).toEqual(["correct"])
    })

    test("should accept a leg half-substituted by its number", () => {
      const formula = eq(sup(v("c"), num(2)), add(sup(num(3), num(2)), sup(v("b"), num(2))))
      expect(statuses(judgeLines(toLines(formula), triangle, { finished: true }))).toEqual(["correct"])
    })

    test("should accept the result left under a square root, asking to finish it", () => {
      const result = judgeLines(toLines(eq(v("c"), sqrt(num(25)))), triangle, { finished: true })
      expect(result.marks[0]).toMatchObject({ status: "correct", hint: UNFINISHED("c") })
      expect(result.solved).toBe(false)
    })

    test("should solve the exercise whichever of these leads to the final answer", () => {
      const formula = eq(sup(v("c"), num(2)), add(sup(v("a"), num(2)), sup(v("b"), num(2))))
      const result = judgeLines(toLines(formula, eq(v("c"), sqrt(num(25))), eq(v("c"), num(5))), triangle, {
        finished: true,
      })
      expect(statuses(result)).toEqual(["correct", "correct", "correct"])
      expect(result.solved).toBe(true)
    })
  })
})
