import { generateKeyBetween } from "@/iink"

describe("generateKeyBetween", () => {
  test("starts a list", () => {
    expect(generateKeyBetween(null, null)).toBe("a0")
  })

  test("goes after the last key or before the first", () => {
    expect(generateKeyBetween("a0", null)).toBe("a1")
    expect(generateKeyBetween(null, "a0")).toBe("Zz")
  })

  test("goes between two keys", () => {
    expect(generateKeyBetween("a0", "a1")).toBe("a0V")
    expect(generateKeyBetween("a1", "a2")).toBe("a1V")
    expect(generateKeyBetween("a0V", "a1")).toBe("a0l")
  })

  test("keeps sorting while appending, whatever the count", () => {
    const keys: string[] = []
    let last: string | null = null
    for (let i = 0; i < 5000; i++) {
      last = generateKeyBetween(last, null)
      keys.push(last)
    }
    expect([...keys].sort()).toEqual(keys)
    expect(new Set(keys).size).toBe(keys.length)
  })

  test("keeps sorting while prepending", () => {
    const keys: string[] = []
    let first: string | null = null
    for (let i = 0; i < 5000; i++) {
      first = generateKeyBetween(null, first)
      keys.unshift(first)
    }
    expect([...keys].sort()).toEqual(keys)
  })

  test("always finds a key strictly between two others, however close", () => {
    let low = "a0"
    const high = "a1"
    for (let i = 0; i < 200; i++) {
      const mid = generateKeyBetween(low, high)
      expect(mid > low && mid < high).toBe(true)
      low = mid
    }
  })

  test("refuses bounds in the wrong order, or equal", () => {
    expect(() => generateKeyBetween("a1", "a0")).toThrow()
    expect(() => generateKeyBetween("a1", "a1")).toThrow()
  })

  test("refuses a key that is not one", () => {
    expect(() => generateKeyBetween("", null)).toThrow()
    expect(() => generateKeyBetween("a10", null)).toThrow()
  })
})
