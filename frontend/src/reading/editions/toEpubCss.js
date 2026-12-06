import { getEdition } from './index'

/**
 * An edition (+ the reader's settings) as plain CSS with no custom properties, so it works
 * inside a book's iframe and can be written into the stylesheet of a generated EPUB.
 *
 * `settings.bookStyles === true` keeps the book's own typography and only repaints the paper.
 */
export function editionToCss(editionOrId, settings = {}) {
  const ed = typeof editionOrId === 'string' ? getEdition(editionOrId) : editionOrId
  const { paper, type } = ed
  const scale = settings.scale || 1
  const size = `${(type.size * scale * 100).toFixed(1)}%`
  const leading = settings.leading || type.leading
  const own = settings.bookStyles === true
  const justify = settings.justify ?? type.justify

  const paintOnly = `
html { color-scheme: ${paper.night ? 'dark' : 'light'}; }
html, body { background: transparent !important; color: ${paper.ink} !important; }
a:any-link { color: ${paper.accent}; }
::selection { background: ${paper.accent}; color: ${paper.night ? '#10151f' : '#fff7ea'}; }
hr { border: 0; border-top: 1px solid ${paper.rule}; }
`
  if (own) return paintOnly

  const separator =
    ed.separator === 'rule'
      ? `hr { border: 0; border-top: 1px solid ${paper.rule}; margin: 2em 25%; }`
      : `hr { border: 0; height: 1.6em; margin: 1.4em 0; text-align: center; color: ${paper.accent}; }
hr::after { content: "${ed.ornament}"; letter-spacing: .4em; }`

  const dropcap =
    ed.dropcap === 'none'
      ? ''
      : `body > p:first-of-type::first-letter, section > p:first-of-type::first-letter, h1 + p::first-letter, h2 + p::first-letter {
  float: left; font-family: ${type.display}; font-weight: 500; line-height: .82; padding: .06em .09em 0 0;
  font-size: ${ed.dropcap === 'illuminated' ? '3.6em' : '3em'}; color: ${paper.accent};
}`

  return `${paintOnly}
html { font-size: ${size}; }
body, p, li, blockquote, dd, td, th {
  font-family: ${type.body} !important;
  line-height: ${leading} !important;
  ${justify ? 'text-align: justify; text-justify: inter-word;' : 'text-align: start;'}
  hyphens: ${type.hyphens ? 'auto' : 'manual'}; -webkit-hyphens: ${type.hyphens ? 'auto' : 'manual'};
  font-variant-numeric: lining-nums;
  orphans: 2; widows: 2;
}
p { margin: 0 0 .7em; text-indent: ${ed.id === 'moderna' ? '0' : '1.3em'}; }
h1, h2, h3, h4, h5, h6 { font-family: ${type.display} !important; font-weight: 500; line-height: 1.15; text-align: center; text-wrap: balance; hyphens: manual; color: ${paper.ink}; }
h1 + p, h2 + p, h3 + p, hr + p { text-indent: 0; }
blockquote { margin: 1em 1.4em; font-style: italic; color: ${paper.soft}; }
img, svg, video { max-width: 100%; height: auto; }
figure { margin: 1em 0; text-align: center; }
figcaption { font-size: .86em; color: ${paper.soft}; font-style: italic; }
table { border-collapse: collapse; }
td, th { border: 1px solid ${paper.rule}; padding: .25em .5em; }
${separator}
${dropcap}
`
}

/** Which font families an edition uses (to copy their @font-face rules into a frame). */
export const editionFamilies = (editionOrId) => {
  const ed = typeof editionOrId === 'string' ? getEdition(editionOrId) : editionOrId
  const names = new Set()
  for (const stack of [ed.type.body, ed.type.display]) for (const m of stack.matchAll(/"([^"]+)"/g)) names.add(m[1])
  return [...names]
}
