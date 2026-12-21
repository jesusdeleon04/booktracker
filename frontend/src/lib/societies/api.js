// Secret Societies: API client (/api/sociedades). Every call is private to the members of a society.
import { api, ApiError, authHeaders } from '../api'

const base = (id) => `/sociedades/${id}`

async function sendForm(path, form) {
  let res
  try {
    res = await fetch(`/api${path}`, { method: 'POST', body: form, headers: authHeaders() })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor.', 0)
  }
  const payload = await res.json().catch(() => null)
  if (!res.ok || payload?.ok === false) throw new ApiError(payload?.error || `Error ${res.status}`, res.status, payload)
  return payload.data
}

/** An image behind the login (emblem, proposal): fetched with the session, handed to the page as a local URL. */
export async function fetchImage(url) {
  const res = await fetch(url, { headers: authHeaders() })
  if (!res.ok) throw new ApiError('No se pudo cargar la imagen.', res.status)
  return URL.createObjectURL(await res.blob())
}

export const societiesApi = {
  mine: () => api.get('/sociedades'),
  found: (body) => api.post('/sociedades', body),
  peekInvite: (code) => api.get(`/sociedades/invite/${encodeURIComponent(code)}`),
  join: (code, alias) => api.post('/sociedades/join', { code, alias }),
  get: (id) => api.get(base(id)),
  edit: (id, body) => api.patch(base(id), body),
  editMe: (id, alias) => api.patch(`${base(id)}/me`, { alias }),
  leave: (id) => api.post(`${base(id)}/leave`),
  dissolve: (id, confirm) => api.post(`${base(id)}/dissolve`, { confirm }),
  setRole: (id, userId, role) => api.patch(`${base(id)}/members/${userId}`, { role }),
  expel: (id, userId) => api.del(`${base(id)}/members/${userId}`),
  invites: (id) => api.get(`${base(id)}/invites`),
  createInvite: (id, body) => api.post(`${base(id)}/invites`, body),
  revokeInvite: (id, inviteId) => api.del(`${base(id)}/invites/${inviteId}`),
  addTopic: (id, name) => api.post(`${base(id)}/topics`, { name }),
  proposeTopic: (id, name) => api.post(`${base(id)}/topic-proposals`, { name }),
  approveTopic: (id, pid) => api.post(`${base(id)}/topic-proposals/${pid}/approve`),
  dropTopicProposal: (id, pid) => api.del(`${base(id)}/topic-proposals/${pid}`),
  setDayVerse: (id, body, author) => api.put(`${base(id)}/verse`, { body, author }),
  removeTopic: (id, topicId) => api.del(`${base(id)}/topics/${topicId}`),
  messages: (id, params) => api.get(`${base(id)}/messages`, params),
  send: (id, body) => api.post(`${base(id)}/messages`, body),
  removeMessage: (id, mid) => api.del(`${base(id)}/messages/${mid}`),
  pin: (id, mid, pinned = true) => api.post(`${base(id)}/messages/${mid}/pin`, { pinned }),
  seal: (id, mid, seal) => api.post(`${base(id)}/messages/${mid}/seals`, { seal }),
  ballot: (id, kind) => api.get(`${base(id)}/ballots/${kind}`),
  openBallot: (id, kind, days) => api.post(`${base(id)}/ballots/${kind}`, { days }),
  proposeSong: (id, trackId) => api.post(`${base(id)}/ballots/anthem/proposals`, { trackId }),
  proposeEmblem: (id, blob, caption) => {
    const form = new FormData()
    form.append('file', blob, 'escudo.webp')
    if (caption) form.append('caption', caption)
    return sendForm(`${base(id)}/ballots/emblem/proposals`, form)
  },
  removeProposal: (id, kind, pid) => api.del(`${base(id)}/ballots/${kind}/proposals/${pid}`),
  vote: (id, kind, proposalId) => api.post(`${base(id)}/ballots/${kind}/vote`, { proposalId }),
  closeBallot: (id, kind) => api.post(`${base(id)}/ballots/${kind}/close`),
  resolveTie: (id, kind, proposalId) => api.post(`${base(id)}/ballots/${kind}/resolve`, { proposalId }),
  proposeAnthemLink: (id, body) => api.post(`${base(id)}/ballots/anthem/proposals`, body),
  proposeAnthemFile: (id, file, title, artist) => {
    const form = new FormData()
    form.append('file', file, file.name || 'himno.mp3')
    form.append('title', title)
    form.append('artist', artist)
    return sendForm(`${base(id)}/ballots/anthem/proposals`, form)
  },
  myVerse: (id, body) => api.put(`${base(id)}/me/verse`, { body }),
  letters: (id) => api.get(`${base(id)}/letters`),
  sendLetter: (id, to, body) => api.post(`${base(id)}/letters`, { to, body }),
  openLetter: (id, lid) => api.post(`${base(id)}/letters/${lid}/open`),
  challenges: (id) => api.get(`${base(id)}/challenges`),
  createChallenge: (id, body) => api.post(`${base(id)}/challenges`, body),
  mark: (id, cid, note) => api.post(`${base(id)}/challenges/${cid}/marks`, { note }),
  unmark: (id, cid) => api.del(`${base(id)}/challenges/${cid}/marks`),
  removeChallenge: (id, cid) => api.del(`${base(id)}/challenges/${cid}`),
  library: (id) => api.get(`${base(id)}/library`),
  anthology: (id) => api.get(`${base(id)}/anthology`),
  myWritings: (id, q) => api.get(`${base(id)}/my-writings`, { q }),
  myWriting: (id, wid) => api.get(`${base(id)}/my-writings/${wid}`),
  events: (id) => api.get(`${base(id)}/events`),
  searchSongs: (q) => api.get('/sociedades/music/search', { q }),
}
