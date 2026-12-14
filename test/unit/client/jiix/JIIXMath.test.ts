import { describe, expect, test } from "@jest/globals"

import type { TJIIXMathExpression } from "@/iink"
import { JIIXMathExpressionType, mathExpressionChildren, mathExpressionScripts } from "@/iink"

const symbol = (id: string): TJIIXMathExpression => ({ type: JIIXMathExpressionType.Symbol, id, label: id })

describe("mathExpressionChildren", () => {
  test("gives the operands of an expression", () => {
    const a = symbol("a")
    const b = symbol("b")
    expect(mathExpressionChildren({ type: "+", id: "sum", operands: [a, b] })).toEqual([a, b])
  })

  test("gives the scripts written right on a variable, after nothing else", () => {
    const z = symbol("z")
    const two = symbol("2")
    const variable: TJIIXMathExpression = {
      type: JIIXMathExpressionType.Variable,
      id: "F",
      label: "F",
      subscript: z,
      superscript: two,
    }
    expect(mathExpressionChildren(variable)).toEqual([z, two])
  })

  test("gives nothing for a leaf", () => {
    expect(mathExpressionChildren(symbol("x"))).toEqual([])
  })
})

describe("mathExpressionScripts", () => {
  test("gives each script written on a symbol with its key, the ones absent left out", () => {
    const two = symbol("2")
    const partial: TJIIXMathExpression = { type: JIIXMathExpressionType.Symbol, id: "d", label: "∂", superscript: two }
    expect(mathExpressionScripts(partial)).toEqual([["superscript", two]])
  })

  test("gives nothing for an expression that carries no script", () => {
    expect(mathExpressionScripts({ type: "+", id: "sum", operands: [symbol("a")] })).toEqual([])
  })
})
