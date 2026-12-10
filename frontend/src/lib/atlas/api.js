// The Atlas API of one book (Fases 2–6 of the backend). Thin wrappers: the server decides everything.
import { api } from '../api'
import { bump, shared } from './revision'

const B = (bookId) => `/atlas/books/${bookId}`

const geminiBody = (opts) => ({ ...(opts?.force ? { force: true } : {}), ...(opts?.chapters?.length ? { chapters: opts.chapters } : {}), ...(opts?.scope ? { scope: opts.scope } : {}) })

const raw = {
  vocab: () => api.get('/atlas/vocab'),
  capabilities: () => api.get('/atlas/capabilities'), // which automatic features this server runs (heavy analysis, Gemini)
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
  inbox: (b, text, attachments) => api.post(`${B(b)}/inbox`, { text, attachments }),
  relations: (b, params) => api.get(`${B(b)}/relations`, params),
  createRelation: (b, body) => api.post(`${B(b)}/relations`, body),
  order: (b) => api.get(`${B(b)}/order`),
  createOrder: (b, body) => api.post(`${B(b)}/order`, body),
  updateOrder: (b, id, body) => api.patch(`${B(b)}/order/${id}`, body),
  deleteOrder: (b, id) => api.del(`${B(b)}/order/${id}`),
  move: (b, id, kind) => api.post(`${B(b)}/entities/${id}/move`, { kind }),
  resonanceArc: (b, entity, from, to) => api.get(`${B(b)}/resonances/arc`, { entity, from, to }),
  // Gemini (optional, on demand): a draft, never saved by the server; not a change, so no revision bump
  // `opts.force` = «Reanalizar»: ignore the server's local cache and read the chapters again; `opts.chapters` = writing ids
  geminiSymbol: (b, id, opts) => api.post(`${B(b)}/entities/${id}/gemini`, geminiBody(opts)),
  geminiCharacter: (b, id, opts) => api.post(`${B(b)}/entities/${id}/gemini`, geminiBody(opts)),
  geminiArc: (b, entity, from, to, opts) => api.post(`${B(b)}/resonances/arc/gemini`, { entity, from, to, ...geminiBody(opts) }),
  evidence: (b, collection, id) => api.get(`${B(b)}/${collection}/${id}/evidence`),
  findings: (b, params) => api.get(`${B(b)}/findings`, params),
  finding: (b, id, action, body) => api.post(`${B(b)}/findings/${id}/${action}`, body),
  place: (b, id, body) => api.post(`${B(b)}/entities/${id}/place`, body),
  scan: (b, id) => api.post(`${B(b)}/entities/${id}/scan`),
  quotes: (b, id) => api.get(`${B(b)}/entities/${id}/quotes`),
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
  // Bloque A
  addEvidence: (b, collection, id, body) => api.post(`${B(b)}/${collection}/${id}/evidence`, body),
  moveEvidence: (b, id, entityId) => api.post(`${B(b)}/evidence/${id}/move`, { entityId }),
  unlinkEvidence: (b, id) => api.post(`${B(b)}/orphans/${id}/unlink`),
  writingQuotes: (b, writingId) => api.get(`${B(b)}/writings/${writingId}/quotes`),
  table: (b) => api.get(`${B(b)}/table`),
  cell: (b, entity, writing) => api.get(`${B(b)}/table/cell`, { entity, writing }),
  config: (b) => api.get(`${B(b)}/config`),
  putConfig: (b, body) => api.put(`${B(b)}/config`, body),
  tagRelation: (b, id, key) => api.post(`${B(b)}/relations/${id}/tag`, { key }),
  updateRelation: (b, id, body) => api.patch(`${B(b)}/relations/${id}`, body),
  deleteRelation: (b, id) => api.del(`${B(b)}/relations/${id}`),
  query: (b, body) => api.post(`${B(b)}/query`, body),
  continuity: (b) => api.get(`${B(b)}/continuity`),
  // Bloque C: lineage and «¿Por qué?»
  kin: (b, params) => api.get(`${B(b)}/kin`, params),
  kinCreate: (b, body) => api.post(`${B(b)}/kin`, body),
  kinType: (b, id, key) => api.patch(`${B(b)}/kin/${id}`, { key }),
  kinDerived: (b, id) => api.get(`${B(b)}/kin/derived/${id}`),
  why: (b, id) => api.get(`${B(b)}/why/${id}`),
  whyLoop: (b, relationIds, group) => api.post(`${B(b)}/why/loop`, { relationIds, group }),
  families: (b) => api.get(`${B(b)}/families`), // the author's families crossed with the text (local engine, computed on demand)
  suggestFamily: (b, entityId) => api.post(`${B(b)}/families/suggest`, { entityId }), // a draft: never saved, so no revision bump
  corpus: () => api.get('/atlas/corpus'), // a read, though it goes by POST: it does not bump the revision
  pulse: (b) => api.get(B(b)), // the summary, never shared: to notice a reading finished elsewhere (the background thread)
  drawer: (writingId, bookId) => api.get(`/atlas/writings/${writingId}/drawer`, bookId ? { book: bookId } : undefined),
}

// Bloque 4: every change bumps the book's shared revision (all the Atlas views reload what they show); the reads views
// make at the same time share one request.
const CHANGES = ['createEntity', 'updateEntity', 'deleteEntity', 'act', 'addAlias', 'removeAlias', 'merge', 'inbox', 'createRelation',
  'createOrder', 'updateOrder', 'deleteOrder', 'move', 'finding', 'place', 'scan', 'orphan', 'undo', 'addEvidence', 'moveEvidence',
  'unlinkEvidence', 'putConfig', 'tagRelation', 'updateRelation', 'deleteRelation', 'kinCreate', 'kinType', 'whyLoop']
const READS = ['summary', 'entities', 'relations', 'order', 'findings', 'orphans', 'footprint', 'graph', 'resonances', 'timeline', 'poetry', 'quotes',
  'writingQuotes', 'table', 'cell', 'config', 'changes', 'continuity', 'families', 'kin', 'kinDerived', 'why']

export const atlasApi = { ...raw }
for (const name of CHANGES) {
  atlasApi[name] = async (b, ...args) => {
    const out = await raw[name](b, ...args)
    bump(b)
    return out
  }
}
for (const name of READS) {
  atlasApi[name] = (b, ...args) => shared(b, `${name}:${JSON.stringify(args)}`, () => raw[name](b, ...args))
}
