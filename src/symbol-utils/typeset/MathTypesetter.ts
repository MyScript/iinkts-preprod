/**
 * @group SymbolUtils
 * @summary A LaTeX formula laid out as an svg, its box given in em of the font size it is drawn at
 */
export type TMathTypeset = {
  svg: SVGSVGElement
  width: number
  /** Whole height, from the top of the box to its bottom */
  height: number
  /** How far the box reaches below the baseline */
  depth: number
}

/**
 * @group SymbolUtils
 * @summary Lays a LaTeX formula out, or gives undefined when it cannot
 */
export type TMathTypesetter = (latex: string) => TMathTypeset | undefined

let typesetter: TMathTypesetter | undefined
let loading: Promise<boolean> | undefined
const listeners = new Set<() => void>()

const notify = (): void => listeners.forEach((listener) => listener())

function install(value: TMathTypesetter): void {
  typesetter = value
  notify()
}

/**
 * @group SymbolUtils
 * @summary Be told each time a typesetter becomes available, to draw math again with it
 * @remarks
 * Math drawn before MathJax was loaded shows its unicode elements until drawn again. Also called
 * once MathJax has fetched glyphs a formula was waiting for (accented or bold letters,
 * double-struck…): that formula showed its unicode elements too, and typesets now.
 * @returns A function that stops the listening
 */
export function onMathTypesetterLoaded(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * @group SymbolUtils
 * @summary The typesetter math is drawn with, once loaded
 * @returns Undefined until {@link loadMathTypesetter} has resolved: math then draws from its unicode elements
 */
export function getMathTypesetter(): TMathTypesetter | undefined {
  return typesetter
}

/**
 * @group SymbolUtils
 * @summary Replace the typesetter math is drawn with, or remove it with undefined
 */
export function setMathTypesetter(value?: TMathTypesetter): void {
  loading = value ? Promise.resolve(true) : undefined
  if (value) {
    install(value)
  } else {
    typesetter = undefined
  }
}

/**
 * @group SymbolUtils
 * @summary Load MathJax, the typesetter converted math is drawn with
 * @remarks
 * Fetched on demand, the first time math is converted: it weighs more than the rest of the library.
 * Call it beforehand for math that was not converted in this page, such as an imported session —
 * math drawn before it resolves falls back to its unicode elements.
 * @returns Whether MathJax could be loaded; a failed load is retried on the next call
 */
export function loadMathTypesetter(): Promise<boolean> {
  if (!loading) {
    const attempt: Promise<boolean> = import("./mathjax/MathJaxTexToSvg")
      .then(({ createTexToSvg }) => {
        // A typesetter set while MathJax was on its way wins: it was asked for last
        if (loading === attempt) {
          install(createTexToSvg(notify))
        }
        return true
      })
      .catch(() => {
        if (loading === attempt) {
          loading = undefined
        }
        return false
      })
    loading = attempt
  }
  return loading
}
