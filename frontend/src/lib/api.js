// Thin fetch wrapper around the Booktracker API (/api is proxied to Flask in dev).
import { supabase } from './supabase'
import { errors, upload as uploadCopy } from './copy'
import { uploadLimitMb } from './bookUpload'

let cachedToken = null
if (supabase) {
  supabase.auth.getSession().then(({ data }) => (cachedToken = data.session?.access_token || null)).catch(() => {})
  supabase.auth.onAuthStateChange((_event, session) => (cachedToken = session?.access_token || null))
}

/** Login header for the Booktracker API (synchronous: also usable while the page unloads). */
export function authHeaders() {
  return cachedToken ? { Authorization: `Bearer ${cachedToken}` } : {}
}

async function freshAuthHeaders() {
  if (!supabase) return {}
  try {
    // getSession refreshes an expired token before we use it.
    const { data } = await supabase.auth.getSession()
    cachedToken = data.session?.access_token || null
  } catch {
    /* keep whatever we had */
  }
  return authHeaders()
}

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.status = status
    this.payload = payload
  }
}

async function request(method, path, { params, body, signal } = {}) {
  let url = `/api${path}`
  if (params) {
    const qs = new URLSearchParams()
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') qs.set(k, v)
    })
    const s = qs.toString()
    if (s) url += `?${s}`
  }
  let res
  try {
    res = await fetch(url, {
      method,
      signal,
      headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(await freshAuthHeaders()) },
      body: body ? JSON.stringify(body) : undefined,
    })
  } catch (err) {
    if (err.name === 'AbortError') throw err
    throw new ApiError(errors.server, 0)
  }
  let payload = null
  try {
    payload = await res.json()
  } catch {
    payload = null
  }
  if (!res.ok || (payload && payload.ok === false)) {
    throw new ApiError(payload?.error || `Error ${res.status}`, res.status, payload)
  }
  return payload ? payload.data : null
}

export const api = {
  get: (path, params, opts) => request('GET', path, { params, ...opts }),
  post: (path, body, opts) => request('POST', path, { body: body ?? {}, ...opts }),
  patch: (path, body) => request('PATCH', path, { body }),
  put: (path, body) => request('PUT', path, { body }),
  del: (path) => request('DELETE', path),

  // catalog
  search: (q, signal) => request('GET', '/catalog/search', { params: { q, limit: 20 }, signal }),
  catalogBook: (id) => request('GET', '/catalog/book', { params: { id } }),
  authors: (q, signal) => request('GET', '/catalog/authors', { params: { q }, signal }),

  // discover
  discoverPlan: (seed = 0) => request('GET', '/discover', { params: { seed } }),
  section: (key, seed = 0) => request('GET', '/discover/section', { params: { key, seed } }),
  similar: (params) => request('GET', '/discover/similar', { params }),
  explore: (kind, key, page = 1) => request('GET', '/explore', { params: { kind, key, page } }),
}

/** Uploaded books (the reader's personal copies). */
export const bookFiles = {
  /** multipart upload with progress: onProgress(0..1). Resolves with the API payload. */
  async upload(file, { cover, meta, onProgress, signal, bookId } = {}) {
    const headers = await freshAuthHeaders() // a token that expired while the dialog was open is refreshed here
    return new Promise((resolve, reject) => {
      const form = new FormData()
      form.append('file', file, file.name)
      if (cover) form.append('cover', cover, 'cover.jpg')
      Object.entries(meta || {}).forEach(([k, v]) => v != null && v !== '' && form.append(k, typeof v === 'string' ? v : JSON.stringify(v)))
      const xhr = new XMLHttpRequest()
      xhr.open('POST', bookId ? `/api/books/${bookId}/file` : '/api/books/upload')
      Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v))
      xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total)
      xhr.onerror = () => reject(new ApiError(errors.server, 0))
      xhr.onabort = () => reject(new DOMException('Aborted', 'AbortError'))
      xhr.onload = () => {
        let payload = null
        try {
          payload = JSON.parse(xhr.responseText)
        } catch {
          /* not json */
        }
        if (xhr.status >= 200 && xhr.status < 300 && payload?.ok) resolve({ ...payload.data, created: xhr.status === 201 })
        // A 413 without JSON comes from the platform in front (Cloud Run cuts requests at 32 MiB).
        else reject(new ApiError(payload?.error || uploadCopy.failure(xhr.status, uploadLimitMb()), xhr.status, payload))
      }
      signal?.addEventListener('abort', () => xhr.abort())
      xhr.send(form)
    })
  },
  remove: (bookId) => request('DELETE', `/books/${bookId}/file`),
  savePosition: (bookId, body) => request('PUT', `/books/${bookId}/position`, { body }),
  highlights: (bookId) => request('GET', `/books/${bookId}/highlights`),
  addHighlight: (bookId, body) => request('POST', `/books/${bookId}/highlights`, { body }),
  editHighlight: (bookId, id, body) => request('PATCH', `/books/${bookId}/highlights/${id}`, { body }),
  removeHighlight: (bookId, id) => request('DELETE', `/books/${bookId}/highlights/${id}`),
  /** Raw file URL (the browser sends no login header on its own: use fetchFile). */
  fileUrl: (bookId) => `/api/books/${bookId}/file`,
  async fetchFile(bookId, { signal, onProgress } = {}) {
    const res = await fetch(`/api/books/${bookId}/file`, { signal, headers: await freshAuthHeaders() })
    if (!res.ok) throw new ApiError(res.status === 404 ? 'Este libro no tiene archivo.' : errors.server, res.status)
    // Big files arrive in chunks without Content-Length; the server then sends the size in X-Content-Length.
    const total = Number(res.headers.get('Content-Length')) || Number(res.headers.get('X-Content-Length')) || 0
    if (!res.body || !onProgress || !total) return res.blob()
    const reader = res.body.getReader()
    const chunks = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      got += value.length
      onProgress(got / total)
    }
    return new Blob(chunks, { type: res.headers.get('Content-Type') || '' })
  },
  freshAuthHeaders: () => freshAuthHeaders(),
}
