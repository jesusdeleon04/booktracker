// The person's own words (names, places, inventions) and what they chose to ignore.
// The dictionary lives in the profile's preferences, so it follows them to every device; what is
// ignored stays in this writing on this device.
import { api } from '../api'
import { useStore } from '../../store/useStore'

export function personalWords() {
  return useStore.getState().profile?.preferences?.dictionary || []
}

/** Adds a word to the person's dictionary (at once here; the server keeps it). */
export async function addPersonalWord(word) {
  const w = String(word || '').trim().toLowerCase()
  if (!w) return personalWords()
  const words = [...new Set([...personalWords(), w])]
  useStore.setState((s) => ({ profile: s.profile ? { ...s.profile, preferences: { ...(s.profile.preferences || {}), dictionary: words } } : s.profile }))
  try {
    await api.patch('/profile', { preferences: { dictionary: words } })
  } catch {
    /* it stays for this session; the next addition sends the whole list again */
  }
  return words
}

const KEY = (id) => `bt-proof-ignored-${id || 'nuevo'}`

export const ignoredIn = {
  read(id) {
    try {
      return JSON.parse(localStorage.getItem(KEY(id)) || '[]')
    } catch {
      return []
    }
  },
  add(id, finding) {
    const list = [...new Set([...ignoredIn.read(id), `${finding.category}:${finding.text}`])].slice(-500)
    try {
      localStorage.setItem(KEY(id), JSON.stringify(list))
    } catch {
      /* private mode: ignored for this session only */
    }
    return list
  },
}
