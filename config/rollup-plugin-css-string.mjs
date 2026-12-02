import { transform } from "lightningcss"

/**
 * Rollup plugin turning a `.css` import into its text: `import style from "./x.css"` gives a
 * string, which the library injects itself in a `<style>` element.
 * @param {{ minify?: boolean }} [options] minify with lightningcss, off for the declaration build
 */
export default function cssString({ minify = false } = {}) {
  return {
    name: "css-string",
    transform(code, id) {
      if (!id.endsWith(".css")) return null
      const css = minify ? transform({ filename: id, code: Buffer.from(code), minify: true }).code.toString() : code
      return { code: `export default ${JSON.stringify(css)}`, map: { mappings: "" } }
    },
  }
}
