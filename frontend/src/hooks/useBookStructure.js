import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import { createBookSaver } from '../lib/bookSaver'
import { unplaced } from '../lib/outline'

/**
 * The workshop's book: sheet + structure, saved together through one queue (see lib/bookSaver.js),
 * with a copy on this device and the conflicts the person decides.
 *
 *   const b = useBookStructure(bookId)
 *   b.status: loading | idle | dirty | saving | offline | conflict | error
 *   b.form, b.tree, b.unplaced, b.conflict, b.savedAt
 *   b.edit(patch) · b.change(tree => tree) · b.flush() · b.resolve('mine' | 'theirs')
 */
export function useBookStructure(bookId) {
  const [state, setState] = useState({ status: 'loading', form: null, tree: [], pool: [], conflict: null, savedAt: 0, error: null })
  const saver = useRef(null)

  useEffect(() => {
    let live = true
    const s = createBookSaver({ bookId, api, onChange: (x) => live && setState(x) })
    saver.current = s
    setState((x) => ({ ...x, status: 'loading' }))
    api
      .get(`/studio/books/${bookId}`)
      .then((sheet) => live && s.load(sheet))
      .catch(() => live && setState((x) => ({ ...x, status: 'failed' })))
    const back = () => s.retry()
    const gone = () => s.state.status === 'dirty' && setState((x) => ({ ...x, status: 'offline' }))
    window.addEventListener('online', back)
    window.addEventListener('offline', gone)
    // leaving the page: what is pending stays on this device
    const hide = () => s.dispose()
    window.addEventListener('pagehide', hide)
    return () => {
      live = false
      window.removeEventListener('online', back)
      window.removeEventListener('offline', gone)
      window.removeEventListener('pagehide', hide)
      s.dispose()
      s.flush().catch(() => {})
    }
  }, [bookId])

  const actions = useMemo(
    () => ({
      edit: (patch) => saver.current?.edit(patch),
      change: (fn) => saver.current?.change(fn),
      touch: (fn) => saver.current?.touch(fn),
      flush: () => saver.current?.flush() ?? Promise.resolve(true),
      resolve: (choice) => saver.current?.resolve(choice),
      retry: () => saver.current?.retry(),
    }),
    [],
  )

  const loose = useMemo(() => unplaced(state.pool, state.tree), [state.pool, state.tree])
  return { ...state, unplaced: loose, ...actions }
}
