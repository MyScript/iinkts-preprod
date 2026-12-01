// Class names and custom properties iink-ts renamed, in stylesheets, markup and script strings.

/** Order matters: the canvas background is renamed before the generic `--iink-` prefix. */
const CSS_RENAMES = [
  [/--iink-editor-bg(?![\w-])/g, "--ms-ink-canvas-bg"],
  [/(?<![\w-])--iink-(?=\w)/g, "--ms-ink-"],
  [/(?<![\w-])ms-editor(?![\w-])/g, "ms-ink"],
  [/(?<![\w-])editor-state(?!\w)/g, "ms-ink-state"],
  [/(?<![\w-])ms-menu-top-left(?![\w-])/g, "ms-menu-action"],
  [/(?<![\w-])ms-menu-top-right(?![\w-])/g, "ms-menu-style"],
  [/(?<![\w-])ms-menu-bottom(?![\w-])/g, "ms-menu-tool"],
]

/**
 * @param {string} text a stylesheet, or any text holding class names
 * @returns {string}
 */
export function migrateCss(text) {
  return CSS_RENAMES.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text)
}

const SCRIPT_BLOCK = /(<script\b([^>]*)>)([\s\S]*?)(<\/script>)/gi
const JS_TYPES = new Set(["", "module", "text/javascript", "application/javascript", "text/babel"])

/** @param {string} attributes */
function isInlineScript(attributes) {
  if (/\ssrc\s*=/i.test(attributes)) return false
  const type = /\stype\s*=\s*["']?([^"'\s>]*)/i.exec(attributes)?.[1] ?? ""
  return JS_TYPES.has(type.toLowerCase())
}

/**
 * Migrates markup: class names everywhere outside scripts, and each inline script through `migrateScript`.
 * Also fits Vue and Svelte single-file components.
 * @param {string} html
 * @param {(code: string, attributes: string, lineOffset: number) => string} migrateScript gets the number of lines above the script
 * @returns {string}
 */
export function migrateHtml(html, migrateScript) {
  let result = ""
  let last = 0
  for (const match of html.matchAll(SCRIPT_BLOCK)) {
    const [, open, attributes, code, close] = match
    result += migrateCss(html.slice(last, match.index))
    const lineOffset = (result + open).split("\n").length - 1
    result += isInlineScript(attributes) ? open + migrateScript(code, attributes, lineOffset) + close : match[0]
    last = match.index + match[0].length
  }
  return result + migrateCss(html.slice(last))
}
