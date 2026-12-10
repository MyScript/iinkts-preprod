// Han ideographs, CJK symbols and punctuation, full-width forms: all drawn one em wide
const CJK_CHAR = /[\p{Script=Han}\u3000-\u303F\uFF00-\uFFEF]/u

/** Width of a char, in em, when the font is not measured: CJK chars are square, others about 0.6 em */
const CJK_CHAR_WIDTH = 1
const OTHER_CHAR_WIDTH = 0.6

/**
 * @group Core
 * @remarks A piece of a label whose chars are all CJK, or all not
 */
export type TCJKRun = {
  text: string
  cjk: boolean
}

/**
 * @group Core
 * @summary Whether a char is a Han ideograph, a CJK punctuation or a full-width form
 */
export function isCJKChar(char: string): boolean {
  return CJK_CHAR.test(char)
}

/**
 * @group Core
 * @summary Splits a label into its CJK and non-CJK runs, in label order
 */
export function splitCJKRuns(label: string): TCJKRun[] {
  const runs: TCJKRun[] = []
  for (const char of label) {
    const cjk = isCJKChar(char)
    const last = runs.at(-1)
    if (last?.cjk === cjk) {
      last.text += char
    } else {
      runs.push({ text: char, cjk })
    }
  }
  return runs
}

/**
 * @group Core
 * @summary Width of a label drawn at a font size, estimated without measuring the font
 */
export function estimateLabelWidth(label: string, fontSize: number): number {
  let width = 0
  for (const char of label) {
    width += isCJKChar(char) ? CJK_CHAR_WIDTH : OTHER_CHAR_WIDTH
  }
  return width * fontSize
}
