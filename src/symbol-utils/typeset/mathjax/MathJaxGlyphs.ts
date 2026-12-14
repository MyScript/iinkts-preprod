/**
 * The glyphs MathJax keeps out of its font and fetches the first time a formula needs one: accented
 * and bold letters, double-struck, calligraphic, fraktur, arrows… Each file is reached through an
 * `import()` of its own, so the per-module build gives it a chunk of its own, fetched only if used.
 * The single-file bundles cannot hold a second chunk: they take `MathJaxGlyphsNone` in its place.
 */
const FILES: Record<string, () => Promise<unknown>> = {
  accents: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/accents.js"),
  "accents-other": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/accents-other.js"),
  arrows: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/arrows.js"),
  calligraphic: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/calligraphic.js"),
  cyrillic: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/cyrillic.js"),
  dingbats: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/dingbats.js"),
  "double-struck": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/double-struck.js"),
  enclosed: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/enclosed.js"),
  fraktur: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/fraktur.js"),
  greek: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/greek.js"),
  "latin-bi": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/latin-bi.js"),
  "latin-b": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/latin-b.js"),
  "latin-i": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/latin-i.js"),
  latin: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/latin.js"),
  math: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/math.js"),
  monospace: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/monospace.js"),
  phonetics: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/phonetics.js"),
  "sans-serif": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/sans-serif.js"),
  script: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/script.js"),
  shapes: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/shapes.js"),
  stretchy: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/stretchy.js"),
  symbols: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/symbols.js"),
  "symbols-other": () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/symbols-other.js"),
  upright: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/upright.js"),
  variants: () => import("@mathjax/mathjax-stix2-font/js/svg/dynamic/variants.js"),
}

/** MathJax asks for a file by path, such as `@mathjax/mathjax-stix2-font/js/svg/dynamic/latin.js` */
export const loadGlyphs: ((path: string) => Promise<unknown>) | undefined = (path) => {
  const name = /([^/]+)\.js$/.exec(path)?.[1]
  const load = name ? FILES[name] : undefined
  return load ? load() : Promise.reject(new Error(`No MathJax glyphs at ${path}`))
}
