import terser from "@rollup/plugin-terser"
import resolve from "@rollup/plugin-node-resolve"
import alias from "@rollup/plugin-alias"
import swc from "@rollup/plugin-swc"
import dts from "rollup-plugin-dts"
import commonjs from "@rollup/plugin-commonjs"
import svg from "rollup-plugin-svg-import"
import cssString from "./rollup-plugin-css-string.mjs"
import injectVersion from "./rollup-plugin-version.mjs"
import { fileURLToPath } from "url"
import path from "path"

const configDir = path.dirname(fileURLToPath(import.meta.url))

// MathJax's own: its TypeScript helpers read `this` at module level, and its modules import each
// other in cycles. Both are harmless and would bury the warnings about our code.
const isMathJaxNoise = (warning) =>
  ["THIS_IS_UNDEFINED", "CIRCULAR_DEPENDENCY"].includes(warning.code) &&
  [warning.id, ...(warning.ids ?? [])].some((id) => id?.includes("node_modules/@mathjax/"))

const srcAlias = { find: "@", replacement: path.resolve(configDir, "../src") }

// MathJax's SVG output imports a default font, New Computer Modern, through this alias of its own:
// point it at the font the library draws with, so New Computer Modern is not bundled at all
const defaultFontAlias = { find: /^#default-font\//, replacement: "@mathjax/mathjax-stix2-font/mjs/" }

// The single-file bundles cannot hold a chunk per MathJax glyph file: they fetch none, and draw a
// glyph the font lacks as text
const noGlyphFilesAlias = {
  find: /^\.\/MathJaxGlyphs$/,
  replacement: path.resolve(configDir, "../src/symbol-utils/typeset/mathjax/MathJaxGlyphsNone.ts"),
}

const library = (output, aliases) => ({
  input: "src/iink.ts",
  onwarn(warning, warn) {
    if (!isMathJaxNoise(warning)) {
      warn(warning)
    }
  },
  output,
  plugins: [
    alias({ entries: [srcAlias, defaultFontAlias, ...aliases] }),
    // Transpile only: types are checked by `yarn typecheck`, with TypeScript 7.
    // The plugin defaults to legacy decorators and loose mode: legacy decorators drop the class
    // fields that have no initializer, which TypeScript keeps for an ESNext target.
    swc({
      include: ["src/**/*.ts"],
      swc: {
        jsc: {
          parser: { syntax: "typescript", decorators: false },
          target: "esnext",
          loose: false,
          transform: { legacyDecorator: false, decoratorMetadata: false },
        },
      },
    }),
    injectVersion(),
    resolve({ browser: true, extensions: [".ts", ".mjs", ".js", ".json"] }),
    commonjs({
      include: ["node_modules/json-css/**"],
      defaultIsModuleExports: true
    }),
    terser({
      keep_fnames: true,
      compress: true,
    }),
    cssString({ minify: true }),
    svg({
      stringify: true
    }),
  ],
})

export default [
  library(
    [
      // The single-file bundles cannot hold a second chunk, so they inline MathJax, which the rest
      // of the library only reaches through a dynamic `import()`
      {
        name: "iink",
        file: "dist/iink.min.js",
        format: "umd",
        exports: "named",
        inlineDynamicImports: true,
      },
      {
        file: "./dist/iink.esm.js",
        format: "esm",
        inlineDynamicImports: true,
      },
    ],
    [noGlyphFilesAlias],
  ),
  library(
    // One file per source module, so a consumer's bundler drops what it does not import: a
    // pre-bundled file cannot be shaken. `package.json#module` and `exports` point here.
    {
      dir: "dist/esm",
      format: "esm",
      preserveModules: true,
      preserveModulesRoot: "src",
      // npm never publishes a nested `node_modules` folder, which is where rollup would put
      // the bundled `json-css`
      entryFileNames: ({ name }) => `${name.replace(/^node_modules\//, "vendor/")}.js`,
    },
    [],
  ),
  {
    input: "src/iink.ts",
    plugins: [
      alias({ entries: [srcAlias] }),
      dts({
        respectExternal: false,
      }),
      cssString(),
    ],
    output: {
      file: `dist/iink.d.ts`,
      format: "es",
    }
  }
]
