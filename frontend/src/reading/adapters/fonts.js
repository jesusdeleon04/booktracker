// Fonts loaded by the page are not inherited by a book's iframe: copy the @font-face rules it needs.
export function fontFaceCss(families) {
  const wanted = new Set(families.map((f) => f.toLowerCase()))
  let css = ''
  for (const sheet of document.styleSheets) {
    let rules
    try {
      rules = sheet.cssRules
    } catch {
      continue
    }
    for (const rule of rules) {
      if (rule.constructor.name !== 'CSSFontFaceRule') continue
      const family = rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim().toLowerCase()
      if (wanted.has(family)) css += `${rule.cssText}\n`
    }
  }
  return css
}
