// Migrates one JavaScript or TypeScript source from iink-ts 3.x / 4.x to 5.x.
// The TypeScript parser locates what to change; the source is edited as text, so its formatting survives.

import { migrateCss } from "./css.mjs"
import {
  EXPORT_METHODS,
  MARKED_EXPORTS,
  MARKED_MEMBERS,
  MARKS,
  OPS,
  OPS_TO_FUNCTION,
  REMOVED_EXPORTS,
  REMOVED_UTIL_MEMBERS,
  RENAMED_CANVAS_TYPES,
  RENAMED_EXPORTS,
  RENAMED_LOGGER_CATEGORIES,
  RENAMED_METHODS,
  UTILS,
} from "./rules.mjs"

export const MARK_TAG = "TODO(iink-ts-migrate):"
const MAX_PASSES = 5
const DOM_LOOKUPS = new Set(["getElementById", "querySelector"])

/**
 * @typedef {{ start: number, end: number, text: string }} Edit
 * @typedef {{ line: number, message: string }} Mark
 * @typedef {{ fileName: string, ts: typeof import("typescript"), exportedNames?: Set<string> | null }} Options
 */

/**
 * Rewrites what can be rewritten safely, then marks, above the line, what needs a person.
 * Running it again on its own output changes nothing.
 * @param {string} source
 * @param {Options} options
 * @returns {{ code: string, edits: number, marks: Mark[] }}
 */
export function migrateScript(source, options) {
  let code = source
  let edits = 0
  for (let pass = 0; pass < MAX_PASSES; pass++) {
    const found = new SourceMigration(code, options).collectEdits()
    if (!found.length) break
    code = applyEdits(code, found)
    edits += found.length
  }
  const marks = new SourceMigration(code, options).collectMarks()
  return { ...insertMarks(code, marks), edits }
}

/**
 * @param {string} code
 * @param {Edit[]} edits
 */
function applyEdits(code, edits) {
  const sorted = [...edits].sort((a, b) => a.start - b.start || a.end - b.end)
  let result = ""
  let last = 0
  for (const edit of sorted) {
    if (edit.start < last) continue // overlaps an edit already taken: the next pass gets it
    result += code.slice(last, edit.start) + edit.text
    last = edit.end
  }
  return result + code.slice(last)
}

/**
 * @param {string} code
 * @param {Mark[]} marks lines are 0-based, in `code`
 * @returns {{ code: string, marks: Mark[] }} marks with the 1-based line of the marked code in the result
 */
function insertMarks(code, marks) {
  if (!marks.length) return { code, marks: [] }
  const eol = code.includes("\r\n") ? "\r\n" : "\n"
  const lines = code.split(eol)
  const output = []
  const placed = []
  lines.forEach((line, index) => {
    const indent = /^\s*/.exec(line)[0]
    const lineMarks = marks.filter((mark) => mark.line === index)
    const existing = precedingMarks(output)
    for (const { message } of lineMarks) {
      const comment = `${indent}// ${MARK_TAG} ${message}`
      if (!existing.includes(comment.trim())) output.push(comment)
    }
    output.push(line)
    lineMarks.forEach(({ message }) => placed.push({ line: output.length, message }))
  })
  return { code: output.join(eol), marks: placed }
}

/** @param {string[]} output */
function precedingMarks(output) {
  const found = []
  for (let i = output.length - 1; i >= 0 && output[i].trim().startsWith(`// ${MARK_TAG}`); i--) {
    found.push(output[i].trim())
  }
  return found
}

class SourceMigration {
  /** @param {string} code @param {Options} options */
  constructor(code, { fileName, ts, exportedNames }) {
    this.ts = ts
    this.exportedNames = exportedNames ?? null
    this.sourceFile = ts.createSourceFile(fileName, code, ts.ScriptTarget.Latest, true, scriptKind(ts, fileName))
    /** @type {Map<string, string>} local name → name exported by iink-ts */
    this.named = new Map()
    /** @type {Set<string>} locals bound to the whole module */
    this.namespaces = new Set()
    /** @type {Map<string, Set<string>>} local `*Ops` → what its references became */
    this.opsNeeds = new Map()
    /** @type {Edit[]} */
    this.edits = []
    /** @type {Mark[]} */
    this.marks = []
    this.scanBindings()
  }

  // ── bindings ────────────────────────────────────────────────────────────────

  scanBindings() {
    const { ts } = this
    let iinkDeclared = false
    this.walk((node) => {
      if (ts.isImportDeclaration(node) && isIinkModule(node.moduleSpecifier)) this.bindImport(node.importClause)
      if (isDeclarationName(ts, node) && node.text === "iink") iinkDeclared = true
    })
    if (!iinkDeclared) this.namespaces.add("iink")
    this.walk((node) => {
      if (ts.isVariableDeclaration(node)) this.bindVariable(node)
    })
  }

  /** @param {import("typescript").ImportClause | undefined} clause */
  bindImport(clause) {
    if (!clause) return
    if (clause.name) this.namespaces.add(clause.name.text)
    const bindings = clause.namedBindings
    if (!bindings) return
    if (this.ts.isNamespaceImport(bindings)) this.namespaces.add(bindings.name.text)
    else bindings.elements.forEach((el) => this.named.set(el.name.text, (el.propertyName ?? el.name).text))
  }

  /** @param {import("typescript").VariableDeclaration} declaration */
  bindVariable({ name, initializer }) {
    const { ts } = this
    const fromModule = initializer && (this.isRequireOfIink(initializer) || this.isNamespace(initializer))
    if (!fromModule) return
    if (ts.isIdentifier(name)) this.namespaces.add(name.text)
    else if (ts.isObjectBindingPattern(name)) {
      name.elements.forEach((el) => {
        if (ts.isIdentifier(el.name)) this.named.set(el.name.text, (el.propertyName ?? el.name).getText())
      })
    }
  }

  /** @param {import("typescript").Node} node */
  isRequireOfIink(node) {
    const { ts } = this
    return (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === "require" &&
      node.arguments.length === 1 &&
      isIinkModule(node.arguments[0])
    )
  }

  /** `iink`, `window.iink`, or a local bound to the module. @param {import("typescript").Node} node */
  isNamespace(node) {
    const { ts } = this
    if (ts.isIdentifier(node)) return this.namespaces.has(node.text) && !this.named.has(node.text)
    return (
      ts.isPropertyAccessExpression(node) &&
      node.name.text === "iink" &&
      ts.isIdentifier(node.expression) &&
      ["window", "globalThis", "self"].includes(node.expression.text)
    )
  }

  /**
   * The name iink-ts exports for `node`, when `node` refers to an iink-ts export.
   * @param {import("typescript").Node} node
   * @returns {string | undefined}
   */
  exportNameOf(node) {
    const { ts } = this
    if (ts.isIdentifier(node)) return this.named.get(node.text)
    if (
      (ts.isPropertyAccessExpression(node) || ts.isQualifiedName(node)) &&
      this.isNamespace(namespacePart(ts, node))
    ) {
      return memberPart(ts, node).text
    }
    return undefined
  }

  // ── edits ───────────────────────────────────────────────────────────────────

  /** @returns {Edit[]} */
  collectEdits() {
    const { ts } = this
    this.walk((node) => {
      if (ts.isIdentifier(node)) this.editIdentifier(node)
      else if (ts.isPropertyAccessExpression(node) || ts.isQualifiedName(node)) this.editMember(node)
      else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || isTemplatePart(ts, node))
        this.editString(node)
      else if (ts.isCallExpression(node)) this.editCall(node)
      else if (ts.isPropertyAssignment(node)) this.editLoggerConfiguration(node)
      else if (ts.isBindingElement(node)) this.editBindingElement(node)
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && isIinkModule(node.moduleSpecifier)) {
        this.editModuleSpecifier(node.moduleSpecifier)
      }
    })
    this.walk((node) => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && isIinkModule(node.moduleSpecifier)) {
        this.editSpecifiers(node)
      }
    })
    return this.edits
  }

  /** @param {import("typescript").Node} node @param {string} text */
  replace(node, text) {
    if (node.getText() !== text) this.edits.push({ start: node.getStart(), end: node.getEnd(), text })
  }

  /** @param {import("typescript").Identifier} node */
  editIdentifier(node) {
    const { ts } = this
    if (!isReference(ts, node)) return
    const exported = this.named.get(node.text)
    if (!exported) return
    if (OPS.has(exported)) this.editOpsReference(node, exported, "")
    else if (RENAMED_EXPORTS.has(exported) && exported === node.text) this.replace(node, RENAMED_EXPORTS.get(exported))
  }

  /** @param {import("typescript").PropertyAccessExpression | import("typescript").QualifiedName} node */
  editMember(node) {
    const { ts } = this
    const member = memberPart(ts, node)
    const owner = namespacePart(ts, node)
    if (this.isNamespace(owner)) {
      if (OPS.has(member.text)) this.editOpsReference(node, member.text, `${owner.getText()}.`)
      else if (RENAMED_EXPORTS.has(member.text)) this.replace(member, RENAMED_EXPORTS.get(member.text))
      return
    }
    if (this.exportNameOf(owner) === "LoggerCategory" && RENAMED_LOGGER_CATEGORIES.has(member.text)) {
      this.replace(member, RENAMED_LOGGER_CATEGORIES.get(member.text))
    } else if (member.text === "editor" && this.isDomLookup(owner)) {
      this.replace(member, "iink")
    }
  }

  /**
   * A reference to a 4.x `*Ops`: the receiver becomes the util, the member its new name.
   * @param {import("typescript").Node} node the `*Ops` reference itself
   * @param {string} opsName
   * @param {string} prefix `"ns."` when reached through the module namespace
   */
  editOpsReference(node, opsName, prefix) {
    const { ts } = this
    const { util, members } = OPS.get(opsName)
    const access = node.parent
    const member = ts.isPropertyAccessExpression(access) && access.expression === node ? access.name.text : undefined
    const fn = member && OPS_TO_FUNCTION.get(`${opsName}.${member}`)
    if (fn) {
      this.need(node, fn, prefix)
      this.replace(access, prefix + fn)
      return
    }
    this.need(node, util, prefix)
    this.replace(node, prefix + util)
    if (member && members[member] && members[member] !== member) this.replace(access.name, members[member])
  }

  /** Records which name a named `*Ops` import must become. */
  need(node, name, prefix) {
    if (prefix) return
    const needs = this.opsNeeds.get(node.getText()) ?? new Set()
    this.opsNeeds.set(node.getText(), needs.add(name))
  }

  /** @param {import("typescript").Node} node */
  isDomLookup(node) {
    const { ts } = this
    const inner = ts.isNonNullExpression(node) ? node.expression : node
    return (
      ts.isCallExpression(inner) &&
      ts.isPropertyAccessExpression(inner.expression) &&
      DOM_LOOKUPS.has(inner.expression.name.text)
    )
  }

  /** @param {import("typescript").LiteralLikeNode} node */
  editString(node) {
    const { ts } = this
    if (ts.isStringLiteral(node) && RENAMED_CANVAS_TYPES.has(node.text)) {
      const quote = node.getText()[0]
      this.replace(node, quote + RENAMED_CANVAS_TYPES.get(node.text) + quote)
      return
    }
    const start = node.getStart() + 1
    const end = node.getEnd() - (ts.isTemplateHead(node) || ts.isTemplateMiddle(node) ? 2 : 1)
    const raw = this.sourceFile.text.slice(start, end)
    const migrated = migrateCss(raw)
    if (migrated !== raw) this.edits.push({ start, end, text: migrated })
  }

  /** @param {import("typescript").CallExpression} node */
  editCall(node) {
    const { ts } = this
    if (!ts.isPropertyAccessExpression(node.expression)) return
    const name = node.expression.name
    const args = node.arguments
    const rewritten = EXPORT_METHODS.has(name.text)
      ? this.exportCall(EXPORT_METHODS.get(name.text), args)
      : name.text === "changeLanguage" && args.length === 1
        ? `updateRecognitionConfiguration({ lang: ${args[0].getText()} })`
        : undefined
    if (rewritten) this.edits.push({ start: name.getStart(), end: node.getEnd(), text: rewritten })
    else if (RENAMED_METHODS.has(name.text)) this.replace(name, RENAMED_METHODS.get(name.text))
  }

  /**
   * `downloadAsSVG(true)` → `download("svg", { scope: "selection" })`; undefined when the call cannot be told apart.
   * @param {{ method: string, format: string }} target
   * @param {readonly import("typescript").Expression[]} args
   */
  exportCall({ method, format }, args) {
    const { ts } = this
    if (method === "exportAs") return args.length ? undefined : `exportAs("${format}")`
    const [selection, options] = args
    if (args.length > (format === "pdf" ? 2 : 1)) return undefined
    const selected = selection ? literalBoolean(ts, selection) : false
    if (selected === undefined) return undefined
    if (!options) return selected ? `download("${format}", { scope: "selection" })` : `download("${format}")`
    if (!selected) return `download("${format}", ${options.getText()})`
    if (!ts.isObjectLiteralExpression(options)) return undefined
    return `download("${format}", { ${['scope: "selection"', ...options.properties.map((p) => p.getText())].join(", ")} })`
  }

  /** `logger: { EDITOR: "debug" }` → `logger: { CANVAS: "debug" }` @param {import("typescript").PropertyAssignment} node */
  editLoggerConfiguration(node) {
    const { ts } = this
    if (propertyName(ts, node.name) !== "logger" || !ts.isObjectLiteralExpression(node.initializer)) return
    for (const property of node.initializer.properties) {
      const key = property.name && propertyName(ts, property.name)
      if (key && RENAMED_LOGGER_CATEGORIES.has(key)) {
        const quote = ts.isStringLiteral(property.name) ? property.name.getText()[0] : ""
        this.replace(property.name, quote + RENAMED_LOGGER_CATEGORIES.get(key) + quote)
      }
    }
  }

  /** `const { Editor: E } = iink` → `const { Canvas: E } = iink` @param {import("typescript").BindingElement} node */
  editBindingElement(node) {
    const { ts } = this
    const pattern = node.parent
    const declaration = pattern.parent
    if (!node.propertyName || !ts.isVariableDeclaration(declaration) || !declaration.initializer) return
    const fromModule = this.isRequireOfIink(declaration.initializer) || this.isNamespace(declaration.initializer)
    const renamed = RENAMED_EXPORTS.get(node.propertyName.getText())
    if (fromModule && renamed) this.replace(node.propertyName, renamed)
  }

  /** `"iink-ts/dist/symbol"` → `"iink-ts"`: every public name is exported from the package root. */
  editModuleSpecifier(specifier) {
    const path = specifier.text
    if (path.startsWith("iink-ts/") && !IINK_BUNDLE.test(path) && !/\.css$/.test(path))
      this.replace(specifier, `${specifier.getText()[0]}iink-ts${specifier.getText()[0]}`)
  }

  /** @param {import("typescript").ImportDeclaration | import("typescript").ExportDeclaration} node */
  editSpecifiers(node) {
    const { ts } = this
    const list = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause
    if (!list || !(ts.isNamedImports(list) || ts.isNamedExports(list))) return
    const texts = list.elements.map((el) => this.specifierTexts(el, ts.isImportDeclaration(node)))
    const unique = [...new Set(texts.flat())]
    if (texts.every((group) => group.length === 1) && unique.length === texts.length) {
      list.elements.forEach((el, i) => this.replace(el, texts[i][0]))
    } else {
      this.replace(list, `{ ${unique.join(", ")} }`)
    }
  }

  /** @returns {string[]} what one specifier becomes: none, one, or several when an `*Ops` split. */
  specifierTexts(element, isImport) {
    const imported = (element.propertyName ?? element.name).text
    const local = element.name.text
    const typeOnly = element.isTypeOnly ? "type " : ""
    if (OPS.has(imported)) {
      const needs = isImport ? this.opsNeeds.get(local) : undefined
      return [...(needs ?? [OPS.get(imported).util])].map((name) => typeOnly + name)
    }
    const renamed = RENAMED_EXPORTS.get(imported) ?? imported
    return [typeOnly + (local === imported ? renamed : `${renamed} as ${local}`)]
  }

  // ── marks ───────────────────────────────────────────────────────────────────

  /** @returns {Mark[]} 0-based lines */
  collectMarks() {
    const { ts } = this
    this.walk((node) => {
      if (ts.isImportDeclaration(node) && isIinkModule(node.moduleSpecifier)) this.markImport(node)
      else if (ts.isPropertyAccessExpression(node)) this.markMember(node)
      else if (ts.isNewExpression(node)) this.markNew(node)
      else if (ts.isCallExpression(node)) this.markCall(node)
      else if (ts.isPropertyAssignment(node) || ts.isMethodDeclaration(node)) this.markProperty(node)
    })
    return this.marks
  }

  /** @param {import("typescript").Node} node @param {string} message */
  mark(node, message) {
    const line = this.sourceFile.getLineAndCharacterOfPosition(markAnchor(this.ts, node).getStart()).line
    if (!this.marks.some((mark) => mark.line === line && mark.message === message)) this.marks.push({ line, message })
  }

  /** @param {import("typescript").ImportDeclaration} node */
  markImport(node) {
    const bindings = node.importClause?.namedBindings
    if (!bindings || !this.ts.isNamedImports(bindings)) return
    for (const el of bindings.elements) this.markExportName(node, (el.propertyName ?? el.name).text)
  }

  markExportName(node, name) {
    if (MARKED_EXPORTS.has(name)) this.mark(node, MARKED_EXPORTS.get(name))
    else if (this.exportedNames && !this.exportedNames.has(name))
      this.mark(node, REMOVED_EXPORTS.get(name) ?? MARKS.removedExport(name))
  }

  /** @param {import("typescript").PropertyAccessExpression} node */
  markMember(node) {
    const member = node.name.text
    const owner = this.exportNameOf(node.expression)
    if (this.isNamespace(node.expression) && /^[A-Z]/.test(member)) this.markExportName(node, member)
    else if (owner && UTILS.has(owner) && REMOVED_UTIL_MEMBERS.has(member))
      this.mark(node, REMOVED_UTIL_MEMBERS.get(member))
    else if (owner === "CanvasEventName" && member === "POINTEREVENTS") this.mark(node, MARKS.POINTEREVENTS)
    else if (MARKED_MEMBERS.has(member)) this.mark(node, MARKED_MEMBERS.get(member))
  }

  /** @param {import("typescript").NewExpression} node */
  markNew(node) {
    const name = this.exportNameOf(node.expression)
    if (name && /^T[A-Z]/.test(name)) this.mark(node, MARKS.typeNotClass(name))
  }

  /** An export method or `changeLanguage` the edits could not rewrite. @param {import("typescript").CallExpression} node */
  markCall(node) {
    const { ts } = this
    if (!ts.isPropertyAccessExpression(node.expression)) return
    const name = node.expression.name.text
    if (EXPORT_METHODS.has(name)) this.mark(node, MARKS.exportSelection)
    else if (name === "changeLanguage") this.mark(node, MARKS.changeLanguage)
  }

  /** @param {import("typescript").PropertyAssignment | import("typescript").MethodDeclaration} node */
  markProperty(node) {
    const { ts } = this
    const key = propertyName(ts, node.name)
    if (ts.isMethodDeclaration(node)) {
      if (MARKED_MEMBERS.has(key)) this.mark(node, MARKED_MEMBERS.get(key))
      else if (key === "hmacKey" && ts.isObjectLiteralExpression(node.parent)) this.mark(node, MARKS.hmacKey)
      return
    }
    if (key === "offlineQueueEnabled") this.mark(node, MARKS.offlineQueueEnabled)
    else if (key === "hmacKey" && (ts.isArrowFunction(node.initializer) || ts.isFunctionExpression(node.initializer))) {
      this.mark(node, MARKS.hmacKey)
    }
  }

  // ── traversal ───────────────────────────────────────────────────────────────

  /** @param {(node: import("typescript").Node) => void} visit */
  walk(visit) {
    const recurse = (node) => {
      visit(node)
      this.ts.forEachChild(node, recurse)
    }
    recurse(this.sourceFile)
  }
}

// ── helpers ─────────────────────────────────────────────────────────────────

function scriptKind(ts, fileName) {
  if (/\.tsx$/.test(fileName)) return ts.ScriptKind.TSX
  if (/\.jsx$/.test(fileName)) return ts.ScriptKind.JSX
  if (/\.[cm]?js$/.test(fileName)) return ts.ScriptKind.JS
  return ts.ScriptKind.TS
}

/** @param {import("typescript").Node | undefined} node */
function isIinkModule(node) {
  if (!node || typeof node.text !== "string") return false
  const path = node.text
  return (
    path === "iink-ts" || path.startsWith("iink-ts/") || IINK_BUNDLE.test(path) || /\/iink-ts(@[^/]*)?\//.test(path)
  )
}

/** The bundle itself, imported by path or from a CDN: `../dist/iink.esm.js`. */
const IINK_BUNDLE = /(^|\/)iink(\.esm|\.min)?\.m?js$/

function namespacePart(ts, node) {
  return ts.isQualifiedName(node) ? node.left : node.expression
}

function memberPart(ts, node) {
  return ts.isQualifiedName(node) ? node.right : node.name
}

const NAMED_PARENTS = [
  "isPropertyAccessExpression",
  "isPropertyAssignment",
  "isPropertyDeclaration",
  "isPropertySignature",
  "isMethodDeclaration",
  "isMethodSignature",
  "isGetAccessorDeclaration",
  "isSetAccessorDeclaration",
  "isEnumMember",
  "isJsxAttribute",
  "isImportSpecifier",
  "isExportSpecifier",
]

/** True for an identifier that names a binding, not a member, a key or an import/export specifier. */
function isReference(ts, node) {
  const parent = node.parent
  if (NAMED_PARENTS.some((guard) => ts[guard](parent)))
    return parent.name !== node && !ts.isImportSpecifier(parent) && !ts.isExportSpecifier(parent)
  if (ts.isQualifiedName(parent)) return parent.left === node
  if (ts.isBindingElement(parent)) return parent.name === node
  return true
}

function isDeclarationName(ts, node) {
  const parent = node.parent
  return (
    ts.isIdentifier(node) &&
    !!parent &&
    parent.name === node &&
    (ts.isVariableDeclaration(parent) ||
      ts.isParameter(parent) ||
      ts.isFunctionDeclaration(parent) ||
      ts.isClassDeclaration(parent) ||
      ts.isImportClause(parent) ||
      ts.isNamespaceImport(parent) ||
      ts.isImportSpecifier(parent) ||
      ts.isBindingElement(parent))
  )
}

function propertyName(ts, name) {
  return ts.isIdentifier(name) || ts.isStringLiteral(name) ? name.text : undefined
}

/** @returns {boolean | undefined} */
function literalBoolean(ts, node) {
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false
  return undefined
}

function isTemplatePart(ts, node) {
  return ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)
}

const SPLIT_LINES = ["isJsxElement", "isJsxSelfClosingElement", "isJsxFragment", "isTemplateExpression"]
const STATEMENT_CONTAINERS = ["isSourceFile", "isBlock", "isModuleBlock", "isCaseClause", "isDefaultClause"]

/** Where a `//` comment can go: the node's own line, unless that line sits inside JSX or a template. */
function markAnchor(ts, node) {
  let outermost
  for (let current = node; current; current = current.parent) {
    if (SPLIT_LINES.some((guard) => ts[guard](current))) outermost = current
  }
  if (!outermost) return node
  let statement = outermost
  while (statement.parent && !STATEMENT_CONTAINERS.some((guard) => ts[guard](statement.parent)))
    statement = statement.parent
  return statement
}
