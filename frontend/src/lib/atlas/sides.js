// The Atlas beside the writing machine, in two bands: a panel on the left, the sheet, a panel on the right. On a wide
// screen the sheet makes room (it narrows and stays centred in what is left, never covered); on a narrow one a single
// panel floats over it as before. Which sides are open and which tab each shows is remembered in this browser.
import { useEffect, useState } from 'react'

export const PANEL_W = 320 // px, each docked panel
export const GAP = 16 // px between a panel and the edge, and between a panel and the sheet
export const SHEET_MAX = 880 // px, the sheet's own width (max-w-[880px])
export const WIDE = '(min-width: 1100px)'
export const SIDE_TABS = ['capitulo', 'fichas', 'citas', 'notas']
const KEY = 'bt.atlas.sides'
const FIRST = { left: null, right: 'capitulo' }

const clean = (v) => (SIDE_TABS.includes(v) ? v : null)

export function loadSides() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null')
    const out = { left: clean(s?.left), right: clean(s?.right) }
    return out.left || out.right ? out : { ...FIRST }
  } catch {
    return { ...FIRST }
  }
}

export function saveSides(sides) {
  try {
    if (sides.left || sides.right) localStorage.setItem(KEY, JSON.stringify({ left: sides.left || null, right: sides.right || null }))
  } catch {
    /* private mode: it is only a preference */
  }
}

/** Open one side with a tab (the other keeps its own), or close it (null). Closing the last side closes the Atlas. */
export const setSide = (sides, side, tab) => ({ ...sides, [side]: tab ? clean(tab) : null })

/** On a narrow screen only one panel fits: the right one, or the left if it is the only one open. */
export function visibleSides(sides, wide) {
  if (wide) return sides
  return sides.right ? { left: null, right: sides.right } : { left: sides.left, right: null }
}

/** Room the sheet leaves on each side for docked panels (0 when nothing is docked, or on a narrow screen). */
export function room(sides, wide) {
  if (!wide) return { left: 0, right: 0 }
  const band = PANEL_W + 2 * GAP
  return { left: sides.left ? band : 0, right: sides.right ? band : 0 }
}

/** Inline style for the sheet column: narrows into the space between the panels and stays centred there. */
export function sheetStyle(sides, wide) {
  const r = room(sides, wide)
  if (!r.left && !r.right) return undefined
  const both = r.left + r.right
  return {
    width: `min(${SHEET_MAX}px, calc(100% - ${both}px))`,
    marginLeft: `calc(${r.left}px + max(0px, (100% - ${both}px - ${SHEET_MAX}px) / 2))`,
    marginRight: 'auto',
  }
}

export function useWide(query = WIDE) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false)
  const [wide, setWide] = useState(get)
  useEffect(() => {
    if (!window.matchMedia) return undefined
    const m = window.matchMedia(query)
    const on = () => setWide(m.matches)
    on()
    m.addEventListener?.('change', on)
    return () => m.removeEventListener?.('change', on)
  }, [query])
  return wide
}
