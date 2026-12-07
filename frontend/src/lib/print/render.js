// Drawing a laid-out book with pdf-lib. Words are encoded once each and placed with a single show operator
// per line (TJ), which is what makes a long book quick and lets justified lines stretch their spaces.
import { PDFDocument, PDFOperator, PDFOperatorNames, beginText, endText, popGraphicsState, pushGraphicsState, rgb, setFillingRgbColor, setFontAndSize, setTextMatrix } from 'pdf-lib'
import fontkit from '@pdf-lib/fontkit'
import { PDF_STYLES, UnsupportedScriptError, fontBytes, hex, sanitize } from '../poemPdf'
import ebBold from '@expo-google-fonts/eb-garamond/700Bold/EBGaramond_700Bold.ttf?url'
import ebBoldItalic from '@expo-google-fonts/eb-garamond/700Bold_Italic/EBGaramond_700Bold_Italic.ttf?url'
import cormorantItalic from '@expo-google-fonts/cormorant-garamond/500Medium_Italic/CormorantGaramond_500Medium_Italic.ttf?url'
import cormorantBold from '@expo-google-fonts/cormorant-garamond/700Bold/CormorantGaramond_700Bold.ttf?url'
import cormorantBoldItalic from '@expo-google-fonts/cormorant-garamond/700Bold_Italic/CormorantGaramond_700Bold_Italic.ttf?url'
import sansBold from '@expo-google-fonts/instrument-sans/700Bold/InstrumentSans_700Bold.ttf?url'
import sansBoldItalic from '@expo-google-fonts/instrument-sans/700Bold_Italic/InstrumentSans_700Bold_Italic.ttf?url'
import courierBoldItalic from '@expo-google-fonts/courier-prime/700Bold_Italic/CourierPrime_700Bold_Italic.ttf?url'

const { clasico, moderno, mecanografiado } = PDF_STYLES
const FACES = {
  eb: { r: clasico.fonts.body, i: clasico.fonts.italic, b: ebBold, bi: ebBoldItalic },
  cormorant: { r: clasico.fonts.title, i: cormorantItalic, b: cormorantBold, bi: cormorantBoldItalic },
  sans: { r: moderno.fonts.body, i: moderno.fonts.italic, b: sansBold, bi: sansBoldItalic },
  courier: { r: mecanografiado.fonts.body, i: mecanografiado.fonts.italic, b: mecanografiado.fonts.title, bi: courierBoldItalic },
}
// Fonts are embedded whole (pdf-lib's subsetting loses letters of these fonts), which is also what KDP asks.
export const FAMILIES = {
  eb: { regular: clasico.fonts.body, italic: clasico.fonts.italic, title: clasico.fonts.body },
  cormorant: { regular: clasico.fonts.title, italic: clasico.fonts.italic, title: clasico.fonts.title },
  sans: { regular: moderno.fonts.body, italic: moderno.fonts.italic, title: moderno.fonts.title },
  courier: { regular: mecanografiado.fonts.body, italic: mecanografiado.fonts.italic, title: mecanografiado.fonts.title },
}

/** The document with the three faces a design needs, and a way to ask how wide a text is. */
export async function openDocument(design, texts, faces = []) {
  const doc = await PDFDocument.create()
  doc.registerFontkit(fontkit)
  const urls = { body: FAMILIES[design.bodyFont].regular, italic: FAMILIES[design.bodyFont].italic, title: FAMILIES[design.titleFont].title }
  // the faces a formatted sheet asks for: `x-<family>-<r|b|i|bi>`
  for (const face of faces) {
    const [, family, variant] = face.split('-')
    urls[face] = FACES[family]?.[variant] || FAMILIES[design.bodyFont].regular
  }
  const byUrl = new Map()
  const fonts = {}
  for (const [role, url] of Object.entries(urls)) {
    // no ligatures or contextual shapes: pdf-lib gives those glyphs a wrong width («q  uien»)
    if (!byUrl.has(url)) byUrl.set(url, await doc.embedFont(await fontBytes(url), { subset: false, features: { liga: false, clig: false, dlig: false, calt: false, rlig: false } }))
    fonts[role] = byUrl.get(url)
  }
  const supported = new Set(fonts.body.getCharacterSet())
  const missing = [...new Set([...sanitize(texts)].filter((c) => c.trim() && !supported.has(c.codePointAt(0))))]
  if (missing.length) throw new UnsupportedScriptError(`Caracteres no disponibles en la tipografía: ${missing.slice(0, 6).join(' ')}`)
  const sets = Object.fromEntries(Object.entries(fonts).map(([role, f]) => [role, role === 'body' ? supported : new Set(f.getCharacterSet())]))
  /** Characters a face cannot draw (an ornament, say) are left out instead of printing an empty box. */
  const clean = (font, s) => [...sanitize(s)].filter((c) => sets[font].has(c.codePointAt(0)) || c === ' ').join('')
  return { doc, fonts, clean, width: (font, s, size) => fonts[font].widthOfTextAtSize(clean(font, s), size) }
}

const num = (doc, v) => doc.context.obj(Math.round(v * 1000) / 1000)

/** Draws every page. `colors` are hex strings {ink, soft, accent, bg?}; no `bg` leaves the paper white. */
export function drawPages({ doc, fonts, clean }, layout, { colors, images }) {
  const { w, h } = layout.trim
  const palette = { ink: hex(colors.ink), soft: hex(colors.soft), accent: hex(colors.accent) }
  const encoded = new Map()
  const enc = (font, s) => {
    const k = `${font}|${s}`
    if (!encoded.has(k)) encoded.set(k, fonts[font].encodeText(clean(font, s)))
    return encoded.get(k)
  }
  for (const model of layout.pages) {
    const page = doc.addPage([w, h])
    if (colors.bg) page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: hex(colors.bg) })
    const keys = new Map()
    const keyOf = (font) => {
      if (!keys.has(font)) keys.set(font, page.node.newFontDictionary(fonts[font].name, fonts[font].ref))
      return keys.get(font)
    }
    for (const it of model.items) {
      if (it.t === 'text') {
        if (!it.words.length || !it.words.join('')) continue
        const parts = []
        it.words.forEach((word, i) => {
          const last = i === it.words.length - 1
          parts.push(enc(it.font, last ? word : `${word} `))
          // justified lines: a negative adjustment (thousandths of the size) widens each space
          if (!last && it.extra) parts.push(num(doc, (-it.extra * 1000) / it.size))
        })
        const c = palette[it.color] || hex(it.color)
        page.pushOperators(
          pushGraphicsState(),
          beginText(),
          setFillingRgbColor(c.red, c.green, c.blue),
          setFontAndSize(keyOf(it.font), it.size),
          setTextMatrix(1, 0, 0, 1, it.x, it.y),
          PDFOperator.of(PDFOperatorNames.ShowTextAdjusted, [doc.context.obj(parts)]),
          endText(),
          popGraphicsState(),
        )
      } else if (it.t === 'image') {
        const img = images.get(it.key)
        if (img) page.drawImage(img, { x: it.x, y: it.y, width: it.w, height: it.h })
      } else if (it.t === 'line') page.drawLine({ start: { x: it.x, y: it.y }, end: { x: it.x + it.w, y: it.y }, thickness: it.thick, color: palette[it.color] || hex(it.color) })
      else if (it.t === 'rule') page.drawLine({ start: { x: it.x, y: it.y }, end: { x: it.x + it.w, y: it.y }, thickness: 0.5, color: palette.accent })
      else if (it.t === 'band') page.drawRectangle({ x: it.x, y: it.y, width: it.w, height: it.h, color: palette.accent })
      else if (it.t === 'frame') page.drawRectangle({ x: it.x, y: it.y, width: it.w, height: it.h, borderColor: palette.accent, borderWidth: it.thin ? 0.6 : 1.2, opacity: 0, borderOpacity: 1 })
    }
  }
  return doc
}

export { rgb }
