// `iink-ts-migrate [--dry-run] [paths…]`: migrates a project from iink-ts 3.x / 4.x to 5.x in place.

import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs"
import { createRequire } from "node:module"
import { extname, join, relative, resolve } from "node:path"
import { fileURLToPath } from "node:url"

import { migrateCss, migrateHtml } from "./css.mjs"
import { MANUAL_CHECKS } from "./rules.mjs"
import { MARK_TAG, migrateScript } from "./script.mjs"

const SCRIPTS = new Set([".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"])
const STYLES = new Set([".css", ".scss", ".sass", ".less"])
const MARKUP = new Set([".html", ".htm", ".vue", ".svelte"])
const SKIPPED_DIRS = new Set(["node_modules", "dist", "build", "out", "coverage", "bower_components"])
const DECLARATIONS = fileURLToPath(new URL("../dist/iink.d.ts", import.meta.url))

const USAGE = `Usage: iink-ts-migrate [--dry-run] [paths…]

Migrates the code that uses iink-ts 3.x or 4.x to 5.x, in place (default path: the current directory).
Renames what can be renamed safely, and leaves a "${MARK_TAG}" comment above what needs a person.
Needs the "typescript" package, from your project or installed next to iink-ts:
  npx -p typescript -p iink-ts iink-ts-migrate src/
Commit your work first, and review the result with \`git diff\`.`

/**
 * @param {string[]} argv
 * @param {{ cwd?: string, log?: (line?: string) => void, declarations?: string }} [context]
 * @returns {number} exit code
 */
export function run(argv, { cwd = process.cwd(), log = console.log, declarations = DECLARATIONS } = {}) {
  if (argv.includes("--help") || argv.includes("-h")) return (log(USAGE), 0)
  const dryRun = argv.includes("--dry-run")
  const paths = argv.filter((arg) => !arg.startsWith("-"))
  const roots = (paths.length ? paths : ["."]).map((path) => resolve(cwd, path))
  const missing = roots.find((root) => !existsSync(root))
  if (missing) return (log(`iink-ts-migrate: no such file or directory: ${missing}`), 1)
  const ts = loadTypeScript(cwd)
  if (!ts)
    return (
      log(
        'iink-ts-migrate: the "typescript" package is needed: add it to your devDependencies, or run "npx -p typescript -p iink-ts iink-ts-migrate".'
      ),
      1
    )
  const exportedNames = readExportedNames(declarations)
  const options = { ts, exportedNames }
  const results = roots
    .flatMap(listFiles)
    .map((file) => migrateFile(file, options))
    .filter(Boolean)
  results.filter((result) => result.changed && !dryRun).forEach(({ file, code }) => writeFileSync(file, code))
  report(results, { cwd, dryRun, log, exportedNames })
  return 0
}

/** The project's own TypeScript first, the one installed next to iink-ts otherwise. */
function loadTypeScript(cwd) {
  for (const from of [join(cwd, "package.json"), import.meta.url]) {
    try {
      return createRequire(from)("typescript")
    } catch {
      // try the next one
    }
  }
  return null
}

/**
 * The names a bundled declaration file exports, or null when it cannot be read.
 * @param {string} file
 * @returns {Set<string> | null}
 */
export function readExportedNames(file) {
  if (!existsSync(file)) return null
  const ts = loadTypeScript(process.cwd())
  if (!ts) return null
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, false)
  const names = new Set()
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
      statement.exportClause.elements.forEach((el) => names.add(el.name.text))
    } else if (statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)) {
      declaredNames(ts, statement).forEach((name) => names.add(name))
    }
  }
  return names
}

function declaredNames(ts, statement) {
  if (ts.isVariableStatement(statement)) {
    return statement.declarationList.declarations.flatMap((d) => (ts.isIdentifier(d.name) ? [d.name.text] : []))
  }
  return statement.name ? [statement.name.text] : []
}

/** @param {string} root */
function listFiles(root) {
  if (statSync(root).isFile()) return [root]
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name)
    if (entry.isDirectory()) return entry.name.startsWith(".") || SKIPPED_DIRS.has(entry.name) ? [] : listFiles(path)
    return isMigratable(entry.name) ? [path] : []
  })
}

/** @param {string} name */
function isMigratable(name) {
  if (/\.min\.(js|css)$/.test(name)) return false
  const extension = extname(name)
  return SCRIPTS.has(extension) || STYLES.has(extension) || MARKUP.has(extension)
}

/**
 * @param {string} file
 * @returns {{ file: string, code: string, changed: boolean, marks: { line: number, message: string }[] } | null}
 */
function migrateFile(file, { ts, exportedNames }) {
  const source = readFileSync(file, "utf8")
  const extension = extname(file)
  const marks = []
  let code
  if (STYLES.has(extension)) code = migrateCss(source)
  else if (SCRIPTS.has(extension)) {
    const result = migrateScript(source, { fileName: file, ts, exportedNames })
    code = result.code
    marks.push(...result.marks)
  } else {
    code = migrateHtml(source, (script, attributes, lineOffset) => {
      const fileName = /\blang\s*=\s*["']?tsx?/.test(attributes) ? "inline.ts" : "inline.js"
      const result = migrateScript(script, { fileName, ts, exportedNames })
      marks.push(...result.marks.map((mark) => ({ ...mark, line: mark.line + lineOffset })))
      return result.code
    })
  }
  return { file, code, changed: code !== source, marks }
}

function report(results, { cwd, dryRun, log, exportedNames }) {
  const changed = results.filter((result) => result.changed)
  const marked = results.filter((result) => result.marks.length)
  const markCount = marked.reduce((count, result) => count + result.marks.length, 0)
  for (const { file, marks } of marked) {
    const path = relative(cwd, file)
    log(path && !path.startsWith("..") ? path : file)
    marks.forEach(({ line, message }) => log(`  ${line}: ${message}`))
  }
  if (marked.length) log()
  if (!exportedNames) log("Could not read the iink-ts declarations: imports that no longer exist were not checked.")
  log(
    `${results.length} files scanned, ${changed.length} files ${dryRun ? "would change" : "changed"}, ${markCount} places to review (search for "${MARK_TAG}").`
  )
  log()
  log("Check by hand, no tool can find these:")
  MANUAL_CHECKS.forEach((check) => log(`  - ${check}`))
}
