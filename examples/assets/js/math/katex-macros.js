/**
 * KaTeX macros for the LaTeX commands of the server 4.6 export that KaTeX does not define
 * (checked with KaTeX 0.12.0 and 0.19.1). Pass them to `katex.render(latex, element, { macros })`.
 * `¢` and `€` have no metrics in the KaTeX fonts: KaTeX warns in the console and draws them in the
 * page font.
 */
export const IINK_KATEX_MACROS = {
  "\\lcm": "\\operatorname{lcm}",
  "\\sfrac": "{}^{#1}\\!/{}_{#2}",
  "\\textcent": "¢",
  "\\texteuro": "€",
}
