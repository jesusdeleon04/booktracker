import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The fields of Eros sit inside dialogs of either theme: their own ink and paper must be enough (WCAG AA).
const css = readFileSync('src/components/pareja/pareja.css', 'utf8')
const rule = (selector) => css.split('\n').find((l) => l.startsWith(`${selector} {`))
const lum = ([r, g, b]) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
const ratio = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05)
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))

describe('Eros · contraste de los campos', () => {
  it('lo escrito y el texto de ayuda se leen sobre el papel del campo, también en un diálogo oscuro', () => {
    const field = rule('.pareja-field')
    expect(field).not.toContain('var(--text)')
    expect(field).toContain('color-scheme: light')
    const ink = hex(field.match(/ color: (#[0-9a-f]{6})/)[1])
    const [r, g, b, a] = field.match(/background: rgba\(([^)]+)\)/)[1].split(',').map(Number)
    const paper = [r, g, b].map((v) => v * a + 0 * (1 - a)) // worst case: black behind
    const help = hex(rule('.pareja-field::placeholder').match(/color: (#[0-9a-f]{6})/)[1])
    expect(ratio(ink, paper)).toBeGreaterThanOrEqual(4.5)
    expect(ratio(help, paper)).toBeGreaterThanOrEqual(4.5)
  })
})
