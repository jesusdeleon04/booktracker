import { createEmitter } from '../adapters/contract'

/** A minimal adapter that honours the contract: the room must work with nothing but this. */
export function createFakeAdapter({ capabilities = {} } = {}) {
  const bus = createEmitter()
  const calls = []
  const rec = (name, ...args) => calls.push([name, ...args])
  let page = 0
  const position = () => ({ locator: { page }, fraction: page / 10, label: `Página ${page + 1}` })
  return {
    calls,
    bus,
    capabilities: { reflow: true, toc: true, search: true, highlights: true, scroll: false, spread: true, edition: true, ...capabilities },
    async open(source) {
      rec('open', source)
      return { meta: { title: 'Libro falso', author: 'Nadie' }, toc: [{ id: 't1', label: 'Capítulo uno', level: 0, target: 1 }] }
    },
    async render(container, opts) {
      rec('render', opts)
      container.dataset.rendered = '1'
      bus.emit('relocate', position())
    },
    goTo(target) {
      rec('goTo', target)
      page = typeof target === 'number' ? target : target?.page ?? page
      bus.emit('relocate', position())
    },
    next() {
      rec('next')
      page += 1
      bus.emit('relocate', position())
    },
    prev() {
      rec('prev')
      page = Math.max(0, page - 1)
      bus.emit('relocate', position())
    },
    position,
    async *search() {},
    applySettings(...a) {
      rec('applySettings', ...a)
    },
    setHighlights(h) {
      rec('setHighlights', h)
    },
    on: (e, fn) => bus.on(e, fn),
    destroy() {
      rec('destroy')
      bus.clear()
    },
  }
}
