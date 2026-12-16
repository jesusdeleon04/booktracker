// Safari/macOS (and iOS) before 15.4 lack a few array and object helpers the app uses. Without them, the first
// letter typed in the formatted sheet threw inside React and the whole screen went black. Loaded first, in main.jsx.
const define = (target, name, fn) => {
  if (typeof target[name] === 'function') return
  Object.defineProperty(target, name, { value: fn, writable: true, configurable: true })
}

define(Array.prototype, 'findLast', function findLast(test, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) if (test.call(thisArg, this[i], i, this)) return this[i]
  return undefined
})
define(Array.prototype, 'findLastIndex', function findLastIndex(test, thisArg) {
  for (let i = this.length - 1; i >= 0; i--) if (test.call(thisArg, this[i], i, this)) return i
  return -1
})
define(Array.prototype, 'at', function at(n) {
  const i = Math.trunc(n) || 0
  const k = i < 0 ? this.length + i : i
  return k < 0 || k >= this.length ? undefined : this[k]
})
define(String.prototype, 'at', function at(n) {
  const i = Math.trunc(n) || 0
  const k = i < 0 ? this.length + i : i
  return k < 0 || k >= this.length ? undefined : this.charAt(k)
})
define(Object, 'hasOwn', (obj, key) => Object.prototype.hasOwnProperty.call(obj, key))
define(String.prototype, 'replaceAll', function replaceAll(search, replacement) {
  if (search instanceof RegExp) {
    if (!search.flags.includes('g')) throw new TypeError('replaceAll must be called with a global RegExp')
    return this.replace(search, replacement)
  }
  const s = String(search)
  if (typeof replacement === 'function') return this.split(s).reduce((acc, part, i) => (i === 0 ? part : acc + replacement(s, 0, String(this)) + part), '')
  return this.split(s).join(String(replacement))
})
