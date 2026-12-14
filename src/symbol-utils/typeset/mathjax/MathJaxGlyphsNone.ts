/**
 * `MathJaxGlyphs` for the single-file bundles, which cannot hold a chunk per glyph file: nothing is
 * fetched. MathJax is not told of any glyph file either, so a glyph its font lacks is drawn at once
 * as text, in the font of the page.
 */
export const loadGlyphs: ((path: string) => Promise<unknown>) | undefined = undefined
