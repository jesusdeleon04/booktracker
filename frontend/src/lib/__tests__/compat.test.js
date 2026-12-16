import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'

// Simulates Safari < 15.4 in a separate realm: the helpers are removed, then compat.js runs.
describe('compat (Safari antiguo)', () => {
  it('añade findLast, at, hasOwn y replaceAll cuando faltan', () => {
    const src = readFileSync(resolve(dirname(fileURLToPath(import.meta.url)), '../compat.js'), 'utf8')
    const ctx = vm.createContext({})
    vm.runInContext('delete Array.prototype.findLast; delete Array.prototype.findLastIndex; delete Array.prototype.at; delete String.prototype.at; delete Object.hasOwn; delete String.prototype.replaceAll', ctx)
    expect(vm.runInContext('typeof [].findLast', ctx)).toBe('undefined')
    vm.runInContext(src, ctx)
    const run = (code) => vm.runInContext(code, ctx)
    expect(run('[1, 2, 3, 4].findLast((n) => n % 2 === 1)')).toBe(3)
    expect(run('[1, 2, 3].findLast((n) => n > 5)')).toBeUndefined()
    expect(run('[1, 2, 3].findLastIndex((n) => n < 3)')).toBe(1)
    expect(run('[1, 2, 3].at(-1)')).toBe(3)
    expect(run("'abc'.at(-2)")).toBe('b')
    expect(run("Object.hasOwn({ a: 1 }, 'a')")).toBe(true)
    expect(run("Object.hasOwn({ a: 1 }, 'b')")).toBe(false)
    expect(run("'a.b.a'.replaceAll('a', 'x')")).toBe('x.b.x')
    expect(run("'a-b-c'.replaceAll('-', (m) => m + m)")).toBe('a--b--c')
  })
})
