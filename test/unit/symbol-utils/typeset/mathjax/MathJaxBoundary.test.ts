import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"

import { describe, expect, test } from "@jest/globals"

/**
 * MathJax weighs more than the rest of the library, so it is fetched on demand: `MathTypesetter`
 * reaches `MathJaxTexToSvg` through a dynamic `import()`, and the bundlers split it off there. One
 * static import of `@mathjax` anywhere else, or of `MathJaxTexToSvg` itself, and it lands in the
 * main bundle again — with nothing failing to say so.
 */
const SRC = join(__dirname, "..", "..", "..", "..", "..", "src")
const ALLOWED = join("symbol-utils", "typeset", "mathjax", "MathJaxTexToSvg.ts")

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry)
    return statSync(full).isDirectory() ? sourceFiles(full) : full.endsWith(".ts") ? [full] : []
  })
}

const staticImportersOf = (pattern: RegExp): string[] =>
  sourceFiles(SRC)
    .filter((file) => pattern.test(readFileSync(file, "utf-8")))
    .map((file) => relative(SRC, file))

describe("MathJax lazy-load boundary", () => {
  test("should keep @mathjax imports confined to MathJaxTexToSvg", () => {
    expect(staticImportersOf(/^\s*import\s[^;]*"@mathjax\//m)).toEqual([ALLOWED])
  })

  test("should never import MathJaxTexToSvg statically", () => {
    expect(staticImportersOf(/^\s*(import|export)\s[^;(]*["'][^"']*MathJaxTexToSvg["']/m)).toEqual([])
  })
})
