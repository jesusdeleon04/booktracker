import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_EDITION } from '../editions'

export const READING_DEFAULTS = {
  edition: DEFAULT_EDITION,
  scale: 1, // 0.8 … 1.6
  leading: 0, // 0 = the edition's own line height
  width: 'normal', // narrow | normal | wide
  flow: 'paginated', // paginated | scrolled
  spread: 'auto', // auto (two pages on wide screens) | single
  justify: null, // null = the edition decides
  bookStyles: false, // true = keep the book's own typography
  pdfFilter: 'none', // none | night (darken scanned pages)
  dust: true, // motes in the lamplight
  lamp: true, // the lamp scene around the book
}

export const WIDTHS = { narrow: 30, normal: 38, wide: 48 } // rem per column

/** The reader's settings, kept in this browser. Shared by every adapter. */
export const useReadingSettings = create(
  persist(
    (set) => ({
      ...READING_DEFAULTS,
      set: (patch) => set(patch),
      reset: () => set({ ...READING_DEFAULTS }),
    }),
    { name: 'bt-reading', version: 1 },
  ),
)

/** Just the values (no actions), for passing to adapters. */
export function pickSettings(s) {
  return Object.fromEntries(Object.keys(READING_DEFAULTS).map((k) => [k, s[k]]))
}
