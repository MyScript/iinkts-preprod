import { afterAll, beforeAll, describe, expect, test } from "@jest/globals"

import {
  getMathTypesetter,
  loadMathTypesetter,
  mathNodeAt,
  mathNodePath,
  mathNodesErasedWith,
  mathUnitOf,
  mathUnitsHitBy,
  rebuildMathLatex,
  setMathTypesetter,
} from "@/iink"

/** The math root MathJax draws the LaTeX into */
const typeset = (latex: string): Element => {
  const root = getMathTypesetter()?.(latex)?.svg.querySelector('[data-mml-node="math"]')
  if (!root) {
    throw new Error(`MathJax could not typeset ${latex}`)
  }
  return root
}

/** The first node of that kind whose LaTeX is that */
const node = (root: Element, kind: string, latex?: string): Element => {
  const found = Array.from(root.querySelectorAll(`[data-mml-node="${kind}"]`)).find(
    (n) => latex === undefined || n.getAttribute("data-latex") === latex
  )
  if (!found) {
    throw new Error(`No ${kind} ${latex ?? ""}`)
  }
  return found
}

/** A primitive drawn by that node itself, not by one of its children */
const ownPrimitive = (mmlNode: Element): Element => {
  const found = Array.from(mmlNode.querySelectorAll("path, rect, use, text")).find(
    (p) => p.closest("[data-mml-node]") === mmlNode
  )
  if (!found) {
    throw new Error(`${mmlNode.getAttribute("data-mml-node")} draws nothing of its own`)
  }
  return found
}

describe("MathLatexEdit", () => {
  beforeAll(async () => {
    await loadMathTypesetter()
  })
  afterAll(() => setMathTypesetter(undefined))

  describe("mathUnitOf", () => {
    test("a digit is its own unit", () => {
      const root = typeset("x^{2}+1")
      const one = node(root, "mn", "1")
      expect(mathUnitOf(ownPrimitive(one))).toBe(one)
    })

    test("the fraction bar stands for the whole fraction", () => {
      const root = typeset("\\frac{1}{2}")
      const fraction = node(root, "mfrac")
      expect(mathUnitOf(ownPrimitive(fraction))).toBe(fraction)
    })

    test("the radical sign stands for the whole root", () => {
      const root = typeset("\\sqrt{5}=")
      const sqrt = node(root, "msqrt")
      expect(mathUnitOf(ownPrimitive(sqrt))).toBe(sqrt)
    })

    test("an integral sign carrying limits stands for the integral and its limits", () => {
      const root = typeset("\\int \\limits ^{x=3}_{x=0}xdx=")
      const integral = node(root, "munderover")
      // MathJax tags the sign `\\limits`, not `\\int`: the first operator is the sign
      const sign = node(integral, "mo")
      expect(mathUnitOf(ownPrimitive(sign))).toBe(integral)
    })

    test("a letter under an exponent is its own unit, not the power", () => {
      const root = typeset("x^{2}")
      const x = node(root, "mi", "x")
      expect(mathUnitOf(ownPrimitive(x))).toBe(x)
    })
  })

  describe("mathUnitsHitBy", () => {
    test("gives each part hit once, whatever number of its primitives are hit", () => {
      const root = typeset("\\sqrt{5}+11")
      const units = mathUnitsHitBy(
        root,
        (primitive) => primitive.closest('[data-mml-node="mn"]')?.getAttribute("data-latex") === "11"
      )
      expect(units).toEqual([node(root, "mn", "11")])
    })

    test("gives nothing when nothing is hit", () => {
      expect(mathUnitsHitBy(typeset("x+1"), () => false)).toEqual([])
    })
  })

  describe("mathNodePath / mathNodeAt", () => {
    test("find the same node again in a fresh drawing of the same LaTeX", () => {
      const path = mathNodePath(node(typeset("x^{2}+1"), "mn", "1"))
      const again = typeset("x^{2}+1")
      expect(mathNodeAt(again, path)).toBe(node(again, "mn", "1"))
    })
  })

  describe("mathNodesErasedWith", () => {
    test("gives an erased leaf alone", () => {
      const root = typeset("x^{2}+1")
      const one = node(root, "mn", "1")
      expect(mathNodesErasedWith(root, [one])).toEqual([one])
    })

    test("gives a whole structure erased by its own drawing", () => {
      const root = typeset("\\sqrt{5}=")
      const sqrt = node(root, "msqrt")
      expect(mathNodesErasedWith(root, [sqrt])).toEqual([sqrt])
    })

    test("gives the whole accent when its base is erased, as the LaTeX drops it", () => {
      const root = typeset("\\vec{v}+1")
      const v = node(root, "mi", "v")
      const [accent] = mathNodesErasedWith(root, [v])
      expect(accent).not.toBe(v)
      expect(accent.contains(v)).toBe(true)
      expect(accent.contains(node(root, "mn", "1"))).toBe(false)
    })

    test("gives the whole matrix when one of its entries is erased", () => {
      const root = typeset("A=\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}")
      const erased = mathNodesErasedWith(root, [node(root, "mn", "1")])
      expect(erased.some((n) => n.contains(node(root, "mn", "4")))).toBe(true)
      expect(erased.some((n) => n.contains(node(root, "mi", "A")))).toBe(false)
    })

    test("gives the whole formula once every leaf is erased", () => {
      const root = typeset("\\frac{1}{2}")
      expect(mathNodesErasedWith(root, [node(root, "mn", "1"), node(root, "mn", "2")])).toEqual([root])
    })
  })

  describe("rebuildMathLatex", () => {
    test("gives the LaTeX back as is when nothing is erased", () => {
      expect(rebuildMathLatex(typeset("x^{2}+1"), [])).toBe("x^{2}+1")
    })

    test("drops an erased leaf", () => {
      const root = typeset("x^{2}+1")
      expect(rebuildMathLatex(root, [node(root, "mn", "1")])).toBe("x^{2}+")
    })

    test("leaves the slot of an erased leaf empty", () => {
      const root = typeset("\\frac{1}{2}")
      expect(rebuildMathLatex(root, [node(root, "mn", "2")])).toBe("\\frac{1}{}")
    })

    test("keeps the fraction command it was written with", () => {
      const root = typeset("x=\\dfrac{1}{2}")
      expect(rebuildMathLatex(root, [node(root, "mn", "2")])).toBe("x=\\dfrac{1}{}")
    })

    test("drops a whole structure with its content", () => {
      const root = typeset("\\sqrt{5}=")
      expect(rebuildMathLatex(root, [node(root, "msqrt")])).toBe("=")
    })

    test("rebuilds an exponent around what is left", () => {
      const root = typeset("x^{2}+y")
      expect(rebuildMathLatex(root, [node(root, "mi", "y")])).toBe("x^{2}+")
      expect(rebuildMathLatex(root, [node(root, "mi", "x")])).toBe("^{2}+y")
    })

    test("rebuilds integral limits, \\limits kept", () => {
      const root = typeset("\\int \\limits ^{x=3}_{x=0}xdx=")
      const integral = node(root, "munderover")
      expect(rebuildMathLatex(root, [node(integral, "mn", "3")])).toBe("\\int\\limits_{x=0}^{x=}xdx=")
    })

    test("rebuilds an untouched integral whose LaTeX MathJax lost to \\limits", () => {
      const root = typeset("\\int \\limits ^{3}_{0}xdx+1")
      expect(rebuildMathLatex(root, [node(root, "mn", "1")])).toBe("\\int\\limits_{0}^{3}xdx+")
    })

    test("keeps a space where a command would swallow the next letter", () => {
      const root = typeset("\\alpha x+1")
      expect(rebuildMathLatex(root, [node(root, "mn", "1")])).toBe("\\alpha x+")
    })

    test("drops a structure it cannot rebuild whole, as soon as one of its leaves goes", () => {
      const root = typeset("A=\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}")
      expect(rebuildMathLatex(root, [node(root, "mn", "1")])).toBe("A=")
    })

    test("drops an accent with its base", () => {
      const root = typeset("\\vec{v}+1")
      expect(rebuildMathLatex(root, [node(root, "mi", "v")])).toBe("+1")
    })

    test("gives undefined once every leaf is erased", () => {
      const root = typeset("\\frac{1}{2}")
      expect(rebuildMathLatex(root, [node(root, "mn", "1"), node(root, "mn", "2")])).toBeUndefined()
    })
  })
})
