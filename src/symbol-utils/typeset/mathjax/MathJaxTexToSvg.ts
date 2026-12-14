/**
 * The only module that imports MathJax: `MathTypesetter` reaches it through a dynamic `import()`, so
 * the bundlers emit it as a chunk of its own, fetched the first time math is converted.
 */
import "@mathjax/src/js/input/tex/ams/AmsConfiguration.js"
import "@mathjax/src/js/input/tex/base/BaseConfiguration.js"
import "@mathjax/src/js/input/tex/noundefined/NoUndefinedConfiguration.js"

import { MathJaxStix2Font } from "@mathjax/mathjax-stix2-font/js/svg.js"
import { browserAdaptor } from "@mathjax/src/js/adaptors/browserAdaptor.js"
import { RegisterHTMLHandler } from "@mathjax/src/js/handlers/html.js"
import { TeX } from "@mathjax/src/js/input/tex.js"
import { mathjax } from "@mathjax/src/js/mathjax.js"
import { SVG } from "@mathjax/src/js/output/svg.js"

import type { TMathTypeset, TMathTypesetter } from "../MathTypesetter"
import { loadGlyphs } from "./MathJaxGlyphs"

/** MathJax sizes its svg in ex; the STIX Two font's x-height is this share of an em */
const EM_PER_EX = 0.479

const lengthInEm = (value: string | null): number => parseFloat(value ?? "0") * EM_PER_EX

function measure(svg: SVGSVGElement): TMathTypeset {
  // vertical-align is minus the depth: how far the box reaches below the baseline
  const depth = -lengthInEm(svg.style.verticalAlign)
  const typeset = {
    svg,
    width: lengthInEm(svg.getAttribute("width")),
    height: lengthInEm(svg.getAttribute("height")),
    depth,
  }
  svg.removeAttribute("style")
  return typeset
}

/** The font when no glyph file can be fetched: a glyph it lacks is drawn as text rather than waited for */
class Stix2FontWithoutGlyphFiles extends MathJaxStix2Font {
  protected static override dynamicFiles = {}
}

/**
 * Runs a conversion and gives the load it must wait for, if any. A formula needing glyphs MathJax
 * has not fetched yet makes it throw an error carrying that load as `retry`; any other error is not
 * MathJax waiting and goes on.
 */
function glyphsFetchedBy(conversion: () => void): Promise<unknown> | undefined {
  try {
    conversion()
    return undefined
  } catch (error) {
    if (error instanceof Error && "retry" in error && error.retry instanceof Promise) {
      return error.retry
    }
    throw error
  }
}

/**
 * @param onGlyphsFetched called once glyphs a formula was waiting for are there: typesetting it
 * again now succeeds
 */
export function createTexToSvg(onGlyphsFetched: () => void): TMathTypesetter {
  RegisterHTMLHandler(browserAdaptor())
  if (loadGlyphs) {
    mathjax.asyncLoad = loadGlyphs
  }
  const fontData = loadGlyphs ? MathJaxStix2Font : Stix2FontWithoutGlyphFiles
  const document = mathjax.document(window.document, {
    InputJax: new TeX({ packages: ["base", "ams", "noundefined"] }),
    // Paths inline rather than shared through ids: a page holds many formulas, cloned on each draw
    OutputJax: new SVG({ fontData, fontCache: "none" }),
  })
  // MathJax is not free, and the renderer redraws often: each formula is converted once
  const cache = new Map<string, TMathTypeset | undefined>()

  // Formulas waiting for glyphs: asked for again meanwhile, they are not converted twice
  const fetching = new Set<string>()

  // A formula can need several glyph files: MathJax asks for one per attempt, so convert again
  // until nothing is missing. Every attempt drops the glyph it asked for, loaded or not: it ends.
  const convert = (latex: string): Promise<void> | undefined =>
    glyphsFetchedBy(() => {
      const svg = (document.convert(latex, { display: true }) as HTMLElement).querySelector("svg")
      cache.set(latex, !svg || svg.querySelector("[data-mml-node='merror']") ? undefined : measure(svg))
    })?.then(
      () => convert(latex),
      () => convert(latex)
    )

  const typesetLater = (waiting: Promise<void>, latex: string): void => {
    fetching.add(latex)
    waiting
      .catch(() => cache.set(latex, undefined))
      .finally(() => {
        fetching.delete(latex)
        onGlyphsFetched()
      })
  }

  return (latex) => {
    if (!cache.has(latex) && !fetching.has(latex)) {
      const waiting = convert(latex)
      if (waiting) {
        typesetLater(waiting, latex)
      }
    }
    const cached = cache.get(latex)
    return cached && { ...cached, svg: cached.svg.cloneNode(true) as SVGSVGElement }
  }
}
