import type { TJiixExpression } from "../../../../../../examples/assets/js/math/lines.js"
import { linesFromJiix } from "../../../../../../examples/assets/js/math/lines.js"
import { eq, missing, mul, num, v } from "./fixtures"

describe("assets/js/math/lines", () => {
  const box = (x: number, y: number) => ({ x, y, width: 20, height: 8 })
  const math = (id: string, label: string, x: number, y: number) => ({
    type: "Math",
    id,
    label,
    "bounding-box": box(x, y),
    expressions: [eq(v("x"), num(Number(label.split("=")[1])))],
  })

  test("should make one line per Math element, top to bottom", () => {
    // The server sends one Math element per written line, in no particular order
    const jiix = { elements: [math("b", "x=2", 10, 40), math("a", "x=1", 10, 20), math("c", "x=3", 10, 60)] }
    expect(linesFromJiix(jiix).map((line) => line.id)).toEqual(["a", "b", "c"])
  })

  test("should order lines on the same row from left to right", () => {
    const jiix = { elements: [math("right", "x=2", 60, 20), math("left", "x=1", 10, 21)] }
    expect(linesFromJiix(jiix).map((line) => line.id)).toEqual(["left", "right"])
  })

  test("should keep the expression, label and box of each line", () => {
    const [line] = linesFromJiix({ elements: [math("a", "x=1", 10, 20)] })
    expect(line).toEqual({ id: "a", label: "x=1", box: box(10, 20), strokes: [], expression: eq(v("x"), num(1)) })
  })

  test("should list the strokes of a line from every level of its expression, sorted", () => {
    // JIIX renames its element ids when it regroups lines: the strokes say which ink a line is
    const stroke = (id: string) => ({ type: "stroke", id: `short-${id}`, "full-id": id })
    const expression = {
      ...eq(v("x"), num(1)),
      items: [stroke("s3")],
      operands: [
        { ...v("x"), items: [stroke("s2")] },
        { ...num(1), items: [stroke("s1"), { type: "glyph" }] },
      ],
    }
    const [line] = linesFromJiix({
      elements: [{ type: "Math", id: "a", label: "x=1", "bounding-box": box(10, 20), expressions: [expression] }],
    })
    expect(line.strokes).toEqual(["s1", "s2", "s3"])
  })

  test("should skip shapes, text and Math elements without an expression", () => {
    const jiix = {
      elements: [
        { type: "Node", id: "triangle", kind: "triangle", "bounding-box": box(0, 0) },
        { type: "Text", id: "text", label: "hello", "bounding-box": box(0, 10) },
        { type: "Math", id: "empty", label: "", "bounding-box": box(0, 20), expressions: [] },
        math("a", "x=1", 10, 30),
      ],
    }
    expect(linesFromJiix(jiix).map((line) => line.id)).toEqual(["a"])
  })

  describe("a line written without its left side", () => {
    // What the server sends for `= 24`: the `=` keeps an empty slot where its left side would be
    const written = (id: string, label: string, y: number, expression: TJiixExpression) => ({
      type: "Math",
      id,
      label,
      "bounding-box": box(10, y),
      expressions: [expression],
    })
    const continued = (right: TJiixExpression) => ({ type: "=", operands: [null, right] })
    const expressions = (...elements: ReturnType<typeof written>[]) =>
      linesFromJiix({ elements }).map((line) => line.expression)

    test("should continue the line above, taking its left side", () => {
      const [, line] = linesFromJiix({
        elements: [
          written("a", "A=6\\times 4", 20, eq(v("A"), mul(num(6), num(4)))),
          written("b", "=24", 40, continued(num(24))),
        ],
      })
      expect(line.expression).toEqual(eq(v("A"), num(24)))
      expect(line.label).toBe("=24")
    })

    test("should keep continuing down a chain of such lines", () => {
      const lines = expressions(
        written("a", "A=6\\times 4", 20, eq(v("A"), mul(num(6), num(4)))),
        written("b", "=4\\times 6", 40, continued(mul(num(4), num(6)))),
        written("c", "=24", 60, continued(num(24)))
      )
      expect(lines[2]).toEqual(eq(v("A"), num(24)))
    })

    test("should continue a calculation that is not an equality", () => {
      const lines = expressions(
        written("a", "6\\times 4", 20, mul(num(6), num(4))),
        written("b", "=24", 40, continued(num(24)))
      )
      expect(lines[1]).toEqual(eq(mul(num(6), num(4)), num(24)))
    })

    test("should mark a side left blank as missing, with no line above to take it from", () => {
      const lines = expressions(
        written("a", "=24", 20, continued(num(24))),
        written("b", "A=", 40, { type: "=", operands: [v("A"), null] })
      )
      expect(lines).toEqual([eq(missing, num(24)), eq(v("A"), missing)])
    })
  })

  test("should accept a JIIX without elements", () => {
    expect(linesFromJiix({})).toEqual([])
    expect(linesFromJiix(undefined)).toEqual([])
  })

  describe("an illustration label between two written lines", () => {
    // A pre-drawn label can sit, by height alone, between two lines the student wrote even though
    // it reads in its own column, off to the side: left out, it cannot be taken as the line above.
    const stroke = (id: string) => ({ type: "stroke", id, "full-id": id })
    const withStrokes = (expression: TJiixExpression, ...ids: string[]) => ({ ...expression, items: ids.map(stroke) })
    const written = (id: string, label: string, y: number, expression: TJiixExpression) => ({
      type: "Math",
      id,
      label,
      "bounding-box": box(10, y),
      expressions: [expression],
    })

    test("should not take an illustration label below as the line above for continuation", () => {
      // The illustration's own label uses a different letter (`A`) than the line the student is
      // continuing (`C`): taking it as the line above would read `A = 24`, not `C = 24`.
      const illustrationLabel = withStrokes(eq(v("A"), num(4)), "illustration-stroke")
      const continuedLine = withStrokes({ type: "=", operands: [null, num(24)] }, "student-stroke")
      const lines = linesFromJiix(
        {
          elements: [
            written("a", "C=6\\times 4", 20, withStrokes(eq(v("C"), mul(num(6), num(4))), "student-stroke-0")),
            written("illustration", "A=4", 60, illustrationLabel),
            written("b", "=24", 80, continuedLine),
          ],
        },
        new Set(["illustration-stroke"])
      )
      expect(lines.map((line) => line.id)).toEqual(["a", "b"])
      expect(lines[1].expression.operands).toEqual([v("C"), num(24)])
    })
  })
})
