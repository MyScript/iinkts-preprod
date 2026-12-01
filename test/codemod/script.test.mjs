import { describe, test } from "node:test"
import assert from "node:assert/strict"
import { createRequire } from "node:module"

import { migrateScript } from "../../codemod/script.mjs"

const ts = createRequire(import.meta.url)("typescript")
const EXPORTS = new Set([
  "Canvas",
  "InkCanvas",
  "InteractiveInkCanvas",
  "TInteractiveInkCanvasOptions",
  "WebSocketClient",
  "TStroke",
  "LoggerCategory",
  "CanvasEventName",
  "StrokeUtil",
  "ShapeUtil",
  "EdgeUtil",
  "DecoratorUtil",
  "toWireStroke",
  "TStrokeCapture",
  "TTransformContext",
  "SymbolGeometry",
])

function migrate(code, fileName = "app.ts") {
  return migrateScript(code, { fileName, ts, exportedNames: EXPORTS })
}

describe("renamed exports", () => {
  test("renames a named import and every reference to it", () => {
    const { code } = migrate(`import { Editor, InteractiveInkEditor } from "iink-ts"
const editor: InteractiveInkEditor = await Editor.load(el, "INTERACTIVEINK")`)
    assert.equal(
      code,
      `import { Canvas, InteractiveInkCanvas } from "iink-ts"
const editor: InteractiveInkCanvas = await Canvas.load(el, "INTERACTIVE_INK")`
    )
  })

  test("keeps the local alias of an aliased import", () => {
    const { code } = migrate(`import { Editor as IinkEditor } from "iink-ts"\nIinkEditor.load(el, "INKV2")`)
    assert.equal(code, `import { Canvas as IinkEditor } from "iink-ts"\nIinkEditor.load(el, "INK_V2")`)
  })

  test("leaves a same-named binding from another package alone", () => {
    const source = `import { Editor } from "tldraw"\nimport { InkEditor } from "iink-ts"\nconst e: Editor = x`
    assert.equal(
      migrate(source).code,
      `import { Editor } from "tldraw"\nimport { InkCanvas } from "iink-ts"\nconst e: Editor = x`
    )
  })

  test("renames type-only imports and re-exports", () => {
    const { code } = migrate(
      `import type { TInteractiveInkEditorOptions } from "iink-ts"\nexport { RecognizerWebSocket } from "iink-ts"`
    )
    assert.equal(
      code,
      `import type { TInteractiveInkCanvasOptions } from "iink-ts"\nexport { WebSocketClient } from "iink-ts"`
    )
  })

  test("renames members of a namespace import, a require and the UMD global", () => {
    assert.equal(
      migrate(`import * as ink from "iink-ts"\nink.Editor.load(el, "INTERACTIVEINK")`).code,
      `import * as ink from "iink-ts"\nink.Canvas.load(el, "INTERACTIVE_INK")`
    )
    assert.equal(
      migrate(`const ink = require("iink-ts")\nnew ink.RecognizerWebSocket()`, "app.js").code,
      `const ink = require("iink-ts")\nnew ink.WebSocketClient()`
    )
    assert.equal(
      migrate(`iink.Editor.load(el, "INTERACTIVEINK")`, "app.js").code,
      `iink.Canvas.load(el, "INTERACTIVE_INK")`
    )
  })

  test("renames a binding destructured from the namespace", () => {
    assert.equal(
      migrate(`const { Editor, EditorTool } = iink\nEditor.load(el)`, "app.js").code,
      `const { Canvas, CanvasTool } = iink\nCanvas.load(el)`
    )
  })

  test("merges two imports that now name the same export", () => {
    const { code } = migrate(
      `import { TTranslateContext, TRotateContext } from "iink-ts"\nlet a: TTranslateContext, b: TRotateContext`
    )
    assert.equal(code, `import { TTransformContext } from "iink-ts"\nlet a: TTransformContext, b: TTransformContext`)
  })

  test("renames LoggerCategory members and logger configuration keys", () => {
    const { code } = migrate(`import { LoggerCategory } from "iink-ts"
const c = { logger: { EDITOR: "debug", RECOGNIZER: "info" } }
log(LoggerCategory.EDITOR_EVENT)`)
    assert.equal(
      code,
      `import { LoggerCategory } from "iink-ts"
const c = { logger: { CANVAS: "debug", CLIENT: "info" } }
log(LoggerCategory.CANVAS_EVENT)`
    )
  })

  test("points a deep import at the package root", () => {
    assert.equal(
      migrate(`import { StrokeUtil } from "iink-ts/dist/symbol"`).code,
      `import { StrokeUtil } from "iink-ts"`
    )
  })

  test("recognizes the bundle imported by path or from a CDN, and leaves the path alone", () => {
    for (const path of [
      "../dist/iink.esm.js",
      "https://cdn.jsdelivr.net/npm/iink-ts@3.3.2/dist/iink.esm.js",
      "iink-ts/dist/iink.esm.js",
    ]) {
      assert.equal(
        migrate(`import { Editor } from "${path}"\nEditor.load(el)`, "app.js").code,
        `import { Canvas } from "${path}"\nCanvas.load(el)`
      )
    }
  })

  test("is idempotent", () => {
    const once = migrate(`import { Editor } from "iink-ts"\nEditor.load(el, "INTERACTIVEINK")`).code
    assert.equal(migrate(once).code, once)
  })
})

describe("symbol *Ops", () => {
  test("moves a member to its family util, under its new name", () => {
    const { code } = migrate(`import { StrokeOps, ShapeCircleOps } from "iink-ts"
StrokeOps.create(style, "pen")
ShapeCircleOps.createBetweenPoints(a, b, style)
StrokeOps.split(s, 2)`)
    assert.equal(
      code,
      `import { StrokeUtil, ShapeUtil } from "iink-ts"
StrokeUtil.createEmpty(style, "pen")
ShapeUtil.createCircleBetweenPoints(a, b, style)
StrokeUtil.split(s, 2)`
    )
  })

  test("turns formatToSend into the toWireStroke function", () => {
    const { code } = migrate(`import { StrokeOps } from "iink-ts"\nsend(StrokeOps.formatToSend(stroke))`)
    assert.equal(code, `import { toWireStroke } from "iink-ts"\nsend(toWireStroke(stroke))`)
  })

  test("marks a removed member", () => {
    const { code, marks } = migrate(`import { StrokeOps } from "iink-ts"\nStrokeOps.updateBounds(stroke)`)
    assert.match(code, /\/\/ TODO\(iink-ts-migrate\): .*updateBounds.*\nStrokeUtil\.updateBounds\(stroke\)/)
    assert.equal(marks.length, 1)
  })
})

describe("canvas methods", () => {
  test("rewrites the nine export methods", () => {
    const { code } = migrate(
      `canvas.downloadAsSVG()
canvas.downloadAsJson(true)
canvas.printAsPDF(false, { mode: "multi" })
canvas.printAsPDF(true)
await canvas.toMarkdown()`,
      "app.js"
    )
    assert.equal(
      code,
      `canvas.download("svg")
canvas.download("json", { scope: "selection" })
canvas.download("pdf", { mode: "multi" })
canvas.download("pdf", { scope: "selection" })
await canvas.exportAs("markdown")`
    )
  })

  test("marks an export call whose selection flag is not a literal", () => {
    const { code, marks } = migrate(`canvas.downloadAsPNG(onlySelection)`, "app.js")
    assert.match(code, /TODO\(iink-ts-migrate\).*\ncanvas\.downloadAsPNG\(onlySelection\)/)
    assert.equal(marks.length, 1)
  })

  test("rewrites changeLanguage and getRootSymbol", () => {
    const { code } = migrate(`await editor.changeLanguage("fr_FR")\nconst s = editor.model.getRootSymbol(id)`, "app.js")
    assert.equal(
      code,
      `await editor.updateRecognitionConfiguration({ lang: "fr_FR" })\nconst s = editor.model.getSymbol(id)`
    )
  })

  test("renames the instance attached to a DOM element", () => {
    assert.equal(
      migrate(`document.getElementById("ink").editor.clear()`, "app.js").code,
      `document.getElementById("ink").iink.clear()`
    )
  })
})

describe("marks", () => {
  test("marks what cannot be rewritten safely, once, above the statement, keeping its indent", () => {
    const source = `function f() {\n  canvas.updateSymbolsStyle(ids, { color: "red" })\n}`
    const first = migrate(source, "app.js")
    assert.match(
      first.code,
      /^function f\(\) \{\n {2}\/\/ TODO\(iink-ts-migrate\): .*updateSymbols.*MIGRATION\.md#.*\n {2}canvas\.updateSymbolsStyle/
    )
    assert.equal(migrate(first.code, "app.js").code, first.code)
  })

  test("marks an import that is no longer exported", () => {
    const { code, marks } = migrate(`import { Canvas, SELECTION_MARGIN } from "iink-ts"\nconst m = SELECTION_MARGIN`)
    assert.equal(marks.length, 1)
    assert.match(code, /TODO\(iink-ts-migrate\): `SELECTION_MARGIN`.*\nimport \{ Canvas, SELECTION_MARGIN \}/)
  })

  test("marks offlineQueueEnabled, a function hmacKey and POINTEREVENTS", () => {
    const { marks } = migrate(`import { CanvasEventName } from "iink-ts"
const c = { server: { hmacKey: async () => key, websocket: { offlineQueueEnabled: false } } }
on(CanvasEventName.POINTEREVENTS)`)
    assert.equal(marks.length, 3)
  })

  test("leaves a file with nothing to migrate untouched", () => {
    const source = `import { Canvas } from "iink-ts"\nawait Canvas.load(el, "INTERACTIVE_INK")\n`
    assert.deepEqual(migrate(source), { code: source, edits: 0, marks: [] })
  })
})

describe("class names in strings", () => {
  test("renames CSS classes and custom properties used from script", () => {
    const { code } = migrate(
      `el.querySelector(".ms-editor .ms-menu-top-left")\nel.style.setProperty("--iink-primary", c)`,
      "app.js"
    )
    assert.equal(code, `el.querySelector(".ms-ink .ms-menu-action")\nel.style.setProperty("--ms-ink-primary", c)`)
  })
})
