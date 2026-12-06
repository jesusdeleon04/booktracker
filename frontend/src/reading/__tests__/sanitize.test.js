// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { BOOK_CSP, sanitizeCss, sanitizeMarkup } from '../adapters/sanitize'

describe('book content is sanitised before it reaches a frame', () => {
  const dirty = `<html xmlns="http://www.w3.org/1999/xhtml"><body onload="steal()">
    <script>alert(1)</script><p onclick="x()">hola <a href="javascript:alert(1)">enlace</a></p>
    <img src="http://evil.test/p.gif" onerror="x()"><iframe src="http://evil.test"></iframe></body></html>`

  it('drops scripts, inline handlers and javascript: links', () => {
    const out = sanitizeMarkup(dirty)
    expect(out).not.toMatch(/<script/i)
    expect(out).not.toMatch(/\son\w+=/i)
    expect(out).not.toMatch(/javascript:/i)
    expect(out).not.toMatch(/<iframe/i)
    expect(out).toContain('hola')
  })

  it('strips remote loads from css', () => {
    const css = sanitizeCss('@import url(http://evil.test/a.css); p { background: url(http://evil.test/x.png); color: red }')
    expect(css).not.toMatch(/evil\.test/)
    expect(css).toMatch(/color: ?red/)
  })

  it('the CSP forbids everything but local images and inline styles', () => {
    expect(BOOK_CSP).toMatch(/default-src 'none'/)
    expect(BOOK_CSP).not.toMatch(/script-src[^;]*(\*|http)/)
  })
})

describe('well-formed XHTML', () => {
  it('is sanitised and gets the CSP meta', () => {
    const out = sanitizeMarkup('<html xmlns="http://www.w3.org/1999/xhtml"><head/><body><script>x()</script><p onclick="y()">ok</p></body></html>')
    expect(out).not.toMatch(/<script|onclick/)
    expect(out).toContain('Content-Security-Policy')
    expect(out).toContain('ok')
  })
})
