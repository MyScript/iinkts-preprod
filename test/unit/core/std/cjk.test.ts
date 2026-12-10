import { describe, expect, test } from "@jest/globals"

import { estimateLabelWidth, isCJKChar, splitCJKRuns } from "@/iink"

describe("cjk", () => {
  describe("isCJKChar", () => {
    test.each(["面", "積", "积", "，", "（", "。"])("should be true for %s", (char) => {
      expect(isCJKChar(char)).toBe(true)
    })

    test.each(["x", "=", "1", "∑", "π", " "])("should be false for %s", (char) => {
      expect(isCJKChar(char)).toBe(false)
    })
  })

  describe("splitCJKRuns", () => {
    test("should return one non CJK run for a latin label", () => {
      expect(splitCJKRuns("x=1/2")).toEqual([{ text: "x=1/2", cjk: false }])
    })

    test("should return one CJK run for a chinese label", () => {
      expect(splitCJKRuns("面积")).toEqual([{ text: "面积", cjk: true }])
    })

    test("should alternate runs in label order", () => {
      expect(splitCJKRuns("面积=3×4米")).toEqual([
        { text: "面积", cjk: true },
        { text: "=3×4", cjk: false },
        { text: "米", cjk: true },
      ])
    })

    test("should return no run for an empty label", () => {
      expect(splitCJKRuns("")).toEqual([])
    })
  })

  describe("estimateLabelWidth", () => {
    test("should count 0.6 em per latin char", () => {
      expect(estimateLabelWidth("x=1", 10)).toBeCloseTo(18)
    })

    test("should count 1 em per CJK char", () => {
      expect(estimateLabelWidth("面积", 10)).toBeCloseTo(20)
    })

    test("should sum mixed chars", () => {
      expect(estimateLabelWidth("面积=1", 10)).toBeCloseTo(32)
    })
  })
})
