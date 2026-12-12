// Nuestro Libro: the couple's state, shared by the doorway, the rail and every space.
import { create } from 'zustand'
import { parejaApi } from '../lib/pareja/api'

export const usePareja = create((set, get) => ({
  data: null, // { status, couple, summary, locked }
  error: null,
  loading: true,

  async load({ quiet = false } = {}) {
    if (!quiet) set({ loading: true })
    try {
      set({ data: await parejaApi.state(), error: null, loading: false })
    } catch (err) {
      set({ error: err.message, loading: false })
    }
  },

  /** Runs a mutation that answers with the new state (invite, accept, close…). */
  async act(fn) {
    const data = await fn()
    set({ data, error: null })
    return data
  },

  /** Cheap refresh after writing something: the summary numbers on the doorway. */
  refresh: () => get().load({ quiet: true }),
}))
