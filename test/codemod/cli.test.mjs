import { afterEach, beforeEach, describe, test } from "node:test"
import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"

import { readExportedNames, run } from "../../codemod/cli.mjs"

const V3_APP = `import { Editor } from "iink-ts"\nconst editor = await Editor.load(el, "INTERACTIVEINK")\neditor.downloadAsPNG(selected)\n`

describe("run", () => {
  let dir
  let output
  const log = (line = "") => output.push(line)
  const files = {
    "src/app.ts": V3_APP,
    "src/style.css": ".ms-editor { --iink-primary: red }\n",
    "src/index.html": `<div class="ms-editor"></div>\n<script>iink.Editor.load(el, "INKV2")</script>\n`,
    "node_modules/lib/index.js": V3_APP,
    "public/iink.min.js": V3_APP,
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "iink-migrate-"))
    output = []
    for (const [path, content] of Object.entries(files)) {
      mkdirSync(join(dir, path, ".."), { recursive: true })
      writeFileSync(join(dir, path), content)
    }
  })
  afterEach(() => rmSync(dir, { recursive: true, force: true }))

  const read = (path) => readFileSync(join(dir, path), "utf8")

  test("migrates scripts, stylesheets and markup, and skips dependencies and minified bundles", () => {
    assert.equal(run([dir], { log }), 0)
    assert.match(
      read("src/app.ts"),
      /import \{ Canvas \} from "iink-ts"\nconst editor = await Canvas\.load\(el, "INTERACTIVE_INK"\)/
    )
    assert.equal(read("src/style.css"), ".ms-ink { --ms-ink-primary: red }\n")
    assert.equal(
      read("src/index.html"),
      `<div class="ms-ink"></div>\n<script>iink.Canvas.load(el, "INK_V2")</script>\n`
    )
    assert.equal(read("node_modules/lib/index.js"), V3_APP)
    assert.equal(read("public/iink.min.js"), V3_APP)
  })

  test("reports each place to review with its line, then the checks no tool can make", () => {
    run([dir], { log })
    const report = output.join("\n")
    assert.match(report, /src\/app\.ts\n {2}4: .*scope: "selection"/)
    assert.match(report, /3 files changed/)
    assert.match(report, /draftSymbol/)
  })

  test("writes nothing on a dry run", () => {
    assert.equal(run(["--dry-run", dir], { log }), 0)
    assert.equal(read("src/app.ts"), V3_APP)
    assert.match(output.join("\n"), /3 files would change/)
  })

  test("fails on a path that does not exist", () => {
    assert.equal(run([join(dir, "missing")], { log }), 1)
  })
})

describe("readExportedNames", () => {
  test("reads the names a bundled declaration file exports", () => {
    const dir = mkdtempSync(join(tmpdir(), "iink-dts-"))
    const file = join(dir, "iink.d.ts")
    writeFileSync(
      file,
      `declare class Canvas {}\ntype TStroke = {}\nexport declare const VERSION: string\nexport { Canvas, TStroke as TStrokeAlias }\n`
    )
    assert.deepEqual([...readExportedNames(file)].sort(), ["Canvas", "TStrokeAlias", "VERSION"])
    rmSync(dir, { recursive: true, force: true })
  })

  test("returns null when there is no declaration file", () => {
    assert.equal(readExportedNames("/nowhere/iink.d.ts"), null)
  })
})
