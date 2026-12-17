// Nuestro Libro: API client (/api/pareja). Every call is private to the two people of a couple.
import { api, ApiError, authHeaders } from '../api'

async function sendPhoto(blob, { width, height } = {}) {
  const form = new FormData()
  form.append('file', blob, 'foto.webp')
  if (width) form.append('width', String(width))
  if (height) form.append('height', String(height))
  let res
  try {
    res = await fetch('/api/pareja/media', { method: 'POST', body: form, headers: authHeaders() })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor para subir la foto.', 0)
  }
  const payload = await res.json().catch(() => null)
  if (!res.ok || payload?.ok === false) throw new ApiError(payload?.error || `Error ${res.status}`, res.status, payload)
  return payload.data
}

async function sendAudio(id, file) {
  const form = new FormData()
  form.append('file', file, file.name || 'audio')
  let res
  try {
    res = await fetch(`/api/pareja/keepsakes/${id}/audio`, { method: 'POST', body: form, headers: authHeaders() })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor para subir el audio.', 0)
  }
  const payload = await res.json().catch(() => null)
  if (!res.ok || payload?.ok === false) throw new ApiError(payload?.error || `Error ${res.status}`, res.status, payload)
  return payload.data
}

/** The farewell copy: fetched with the session, then handed to the browser as a file. */
async function downloadCopy() {
  let res
  try {
    res = await fetch('/api/pareja/farewell/export', { headers: authHeaders() })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', 0)
  }
  if (!res.ok) throw new ApiError(`No se pudo preparar tu copia (${res.status}).`, res.status)
  const name = /filename="?([^";]+)"?/.exec(res.headers.get('Content-Disposition') || '')?.[1] || 'eros.zip'
  const url = URL.createObjectURL(await res.blob())
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

export const parejaApi = {
  downloadCopy,
  confirmFarewell: () => api.post('/pareja/farewell/confirm'),
  state: () => api.get('/pareja/state'),
  candidates: () => api.get('/pareja/candidates'),
  invite: (userId, message) => api.post('/pareja/invite', { userId, message }),
  accept: () => api.post('/pareja/invite/accept'),
  decline: () => api.post('/pareja/invite/decline'),
  cancel: () => api.del('/pareja/invite'),
  close: () => api.post('/pareja/close'),
  setStarted: (startedOn) => api.patch('/pareja/couple', { startedOn }),
  summary: () => api.get('/pareja/summary'),

  letters: (box = 'all') => api.get('/pareja/letters', { box }),
  letter: (id) => api.get(`/pareja/letters/${id}`),
  createLetter: (body) => api.post('/pareja/letters', body),
  editLetter: (id, body) => api.patch(`/pareja/letters/${id}`, body),
  deleteDraft: (id) => api.del(`/pareja/letters/${id}`),
  sendLetter: (id) => api.post(`/pareja/letters/${id}/send`),
  hideLetter: (id) => api.post(`/pareja/letters/${id}/hide`),
  withdrawLetter: (id) => api.post(`/pareja/letters/${id}/withdraw`),

  book: () => api.get('/pareja/book'),
  createChapter: (title) => api.post('/pareja/chapters', { title }),
  renameChapter: (id, title) => api.patch(`/pareja/chapters/${id}`, { title }),

  musicSearch: (q) => api.get('/pareja/music/search', { q }),
  objects: (kind) => api.get('/pareja/objects', kind ? { kind } : undefined),
  createObject: (body) => api.post('/pareja/objects', body),
  editObject: (id, body) => api.patch(`/pareja/objects/${id}`, body),
  withdrawObject: (id) => api.del(`/pareja/objects/${id}`),
  uploadPhoto: sendPhoto,
  /** Photos are private: fetched with the session and shown from memory. */
  async photoUrl(url) {
    const res = await fetch(url, { headers: authHeaders() })
    if (!res.ok) throw new ApiError('No se pudo cargar la foto.', res.status)
    return URL.createObjectURL(await res.blob())
  },

  keepsakes: () => api.get('/pareja/keepsakes'),
  createKeepsake: (body) => api.post('/pareja/keepsakes', body),
  editKeepsake: (id, body) => api.patch(`/pareja/keepsakes/${id}`, body),
  withdrawKeepsake: (id) => api.del(`/pareja/keepsakes/${id}`),
  openKeepsake: (id) => api.post(`/pareja/keepsakes/${id}/open`),
  addTurn: (id, text) => api.post(`/pareja/keepsakes/${id}/turn`, { text }),
  redeemVoucher: (id) => api.post(`/pareja/keepsakes/${id}/redeem`),
  uploadKeepsakeAudio: sendAudio,

  sheets: () => api.get('/pareja/sheets'),
  createSheet: (body) => api.post('/pareja/sheets', body),
  editSheet: (id, body) => api.patch(`/pareja/sheets/${id}`, body),
  deleteSheet: (id) => api.del(`/pareja/sheets/${id}`),
  paste: (body) => api.post('/pareja/items', body),
  editItem: (id, body) => api.patch(`/pareja/items/${id}`, body),
  removeItem: (id) => api.del(`/pareja/items/${id}`),

  plans: () => api.get('/pareja/plans'),
  createPlan: (body) => api.post('/pareja/plans', body),
  editPlan: (id, body) => api.patch(`/pareja/plans/${id}`, body),
  withdrawPlan: (id) => api.del(`/pareja/plans/${id}`),
}
