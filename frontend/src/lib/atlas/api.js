// The Atlas API of one book (Fases 2–6 of the backend). Thin wrappers: the server decides everything.
import { api } from '../api'

const B = (bookId) => `/atlas/books/${bookId}`

export const atlasApi = {
  vocab: () => api.get('/atlas/vocab'),
  summary: (b) => api.get(B(b)),
  entities: (b, params) => api.get(`${B(b)}/entities`, params),
  entity: (b, id) => api.get(`${B(b)}/entities/${id}`),
  createEntity: (b, body) => api.post(`${B(b)}/entities`, body),
  updateEntity: (b, id, body) => api.patch(`${B(b)}/entities/${id}`, body),
  deleteEntity: (b, id) => api.del(`${B(b)}/entities/${id}`),
  act: (b, collection, id, action, body) => api.post(`${B(b)}/${collection}/${id}/${action}`, body),
  addAlias: (b, id, form) => api.post(`${B(b)}/entities/${id}/aliases`, { form }),
  removeAlias: (b, aliasId) => api.del(`${B(b)}/aliases/${aliasId}`),
  merge: (b, keepId, mergeIds) => api.post(`${B(b)}/entities/merge`, { keepId, mergeIds }),
  inbox: (b, text) => api.post(`${B(b)}/inbox`, { text }),
  relations: (b, params) => api.get(`${B(b)}/relations`, params),
  createRelation: (b, body) => api.post(`${B(b)}/relations`, body),
  order: (b) => api.get(`${B(b)}/order`),
  createOrder: (b, body) => api.post(`${B(b)}/order`, body),
  evidence: (b, collection, id) => api.get(`${B(b)}/${collection}/${id}/evidence`),
  findings: (b, params) => api.get(`${B(b)}/findings`, params),
  finding: (b, id, action) => api.post(`${B(b)}/findings/${id}/${action}`),
  orphans: (b) => api.get(`${B(b)}/orphans`),
  orphan: (b, id, action, body) => api.post(`${B(b)}/orphans/${id}/${action}`, body),
  changes: (b) => api.get(`${B(b)}/changes`),
  undo: (b, id) => api.post(`${B(b)}/changes/${id}/undo`),
  analyze: (b) => api.post(`${B(b)}/analyze`),
  run: (id) => api.get(`/atlas/runs/${id}`),
  footprint: (b) => api.get(`${B(b)}/footprint`),
  graph: (b) => api.get(`${B(b)}/graph`),
  resonances: (b, params) => api.get(`${B(b)}/resonances`, params),
  timeline: (b) => api.get(`${B(b)}/timeline`),
  poetry: (b) => api.get(`${B(b)}/poetry`),
  drawer: (writingId, bookId) => api.get(`/atlas/writings/${writingId}/drawer`, bookId ? { book: bookId } : undefined),
}
