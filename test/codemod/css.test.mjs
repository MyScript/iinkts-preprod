import { describe, test } from "node:test"
import assert from "node:assert/strict"

import { migrateCss, migrateHtml } from "../../codemod/css.mjs"

describe("migrateCss", () => {
  test("renames the root class, the state badge and the menu position classes", () => {
    assert.equal(
      migrateCss(".ms-editor .editor-state-icon, .ms-menu-top-left, .ms-menu-top-right, .ms-menu-bottom { top: 0 }"),
      ".ms-ink .ms-ink-state-icon, .ms-menu-action, .ms-menu-style, .ms-menu-tool { top: 0 }"
    )
  })

  test("renames the custom properties, the canvas background first", () => {
    assert.equal(
      migrateCss(":root { --iink-editor-bg: #fff; --iink-primary: red; color: var(--iink-primary) }"),
      ":root { --ms-ink-canvas-bg: #fff; --ms-ink-primary: red; color: var(--ms-ink-primary) }"
    )
  })

  test("leaves look-alike names alone", () => {
    const css = ".ms-editor-toolbar, .my-editor-state, .ms-menu-bottom-bar { color: red }"
    assert.equal(migrateCss(css), css)
  })

  test("is idempotent", () => {
    const once = migrateCss(".ms-editor { --iink-primary: red }")
    assert.equal(migrateCss(once), once)
  })
})

describe("migrateHtml", () => {
  test("migrates class attributes and style blocks, and hands inline scripts to the script migration", () => {
    const html = `<style>.ms-editor { color: red }</style>
<div class="ms-editor"></div>
<script src="iink.min.js"></script>
<script>iink.Editor.load(el)</script>`
    const scripts = []
    const out = migrateHtml(html, (code) => {
      scripts.push(code)
      return code.replace("Editor", "Canvas")
    })
    assert.deepEqual(scripts, ["iink.Editor.load(el)"])
    assert.equal(
      out,
      `<style>.ms-ink { color: red }</style>
<div class="ms-ink"></div>
<script src="iink.min.js"></script>
<script>iink.Canvas.load(el)</script>`
    )
  })
})
