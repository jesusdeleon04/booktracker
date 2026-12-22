import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import TypewriterBase from '../../components/studio/TypewriterBase'
import { societiesApi } from '../../lib/societies/api'
import { Head, shortDate, useSociety } from './shared'

const TABS = [['in', 'Recibidas'], ['out', 'Enviadas'], ['draft', 'Borradores']]

/** Cartas entre miembros: sobres lacrados que solo abre su destinatario. El borrador vive en tu navegador. */
export default function Cartas() {
  const { society } = useSociety()
  const me = society.roster.find((m) => m.mine)
  const others = society.roster.filter((m) => !m.mine)
  const draftKey = `lectio-soc-draft-${society.id}-${me?.userId}`
  const stored = () => { try { return JSON.parse(localStorage.getItem(draftKey)) } catch { return null } }
  const [draft, setDraft] = useState(stored)
  const [rows, setRows] = useState(null)
  const [tab, setTab] = useState('in')
  const [writing, setWriting] = useState(false)
  const [open, setOpen] = useState(null)
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const load = useCallback(() => societiesApi.letters(society.id).then(setRows).catch((e) => setError(e.message)), [society.id])
  useEffect(() => { load() }, [load])

  const keep = (next) => {
    setDraft(next)
    try {
      if (next?.body) localStorage.setItem(draftKey, JSON.stringify(next))
      else localStorage.removeItem(draftKey)
    } catch { /* a full or private storage only loses the draft on reload */ }
  }
  const write = (to) => { keep({ to: to || draft?.to || others[0]?.userId, body: draft?.body || '' }); setWriting(true); setOpen(null) }
  const send = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await societiesApi.sendLetter(society.id, draft.to, draft.body)
      keep(null)
      setWriting(false)
      setTab('out')
      await load()
    } catch (err) { setError(err.message) } finally { setBusy(false) }
  }
  const read = async (letter) => {
    setWriting(false)
    try {
      setOpen(await societiesApi.openLetter(society.id, letter.id))
      await load()
    } catch (e) { setError(e.message) }
  }
  const mine = (rows || []).filter((r) => (tab === 'out' ? r.sent : !r.sent))
  const sealed = (rows || []).filter((r) => !r.sent && !r.openedAt).length
  const sender = open && !open.sent ? others.find((m) => m.name === open.from) : null

  return (
    <main className="soc-wrap">
      <Head title="Cartas entre miembros">Correspondencia lacrada: solo la leen quien la escribe y quien la recibe.</Head>
      <div className="soc-row soc-center" role="group" aria-label="Bandejas">
        {TABS.map(([id, label]) => (
          <button key={id} type="button" className="soc-tab" aria-pressed={tab === id && !writing} onClick={() => { setTab(id); setWriting(false); setOpen(null) }}>
            {label}{id === 'in' && sealed > 0 ? ` (${sealed})` : ''}
          </button>
        ))}
        <button type="button" className="soc-btn is-wax is-small" disabled={!others.length} onClick={() => write()}><Plus size={14} /> Redactar carta</button>
      </div>
      {!others.length && <p className="soc-muted soc-center">Cuando entre alguien más en la sociedad podrás escribirle.</p>}
      {error && <p className="soc-error" role="alert">{error}</p>}

      <div className="soc-desk">
        <section aria-label="Sobres" className="soc-envelopes">
          {tab === 'draft' ? (
            draft?.body ? (
              <button type="button" className="soc-parch soc-env" onClick={() => write()}>
                <span className="soc-label">Borrador para {others.find((m) => m.userId === draft.to)?.name || '…'}</span>
                <span className="soc-env-line">{draft.body}</span>
              </button>
            ) : <p className="soc-muted">No tienes borradores.</p>
          ) : (
            <>
              {rows && mine.length === 0 && <p className="soc-muted">{tab === 'out' ? 'Aún no has enviado ninguna carta.' : 'Aún no te ha escrito nadie.'}</p>}
              {mine.map((r) => (
                <button key={r.id} type="button" className={`soc-parch soc-env${r.openedAt ? '' : ' is-sealed'}`} onClick={() => read(r)}>
                  <span className="soc-wax is-small" aria-hidden="true" />
                  <strong>{r.sent ? `Para: ${r.to}` : `De: ${r.from}`}</strong>
                  <span className="soc-label">{shortDate(r.createdAt)} · {r.openedAt ? 'abierta' : 'lacrada'}</span>
                  {r.body && <span className="soc-env-line">{r.body}</span>}
                </button>
              ))}
            </>
          )}
        </section>

        <section aria-label="El escritorio">
          {writing && draft ? (
            <form className="soc-typewriter" onSubmit={send}>
              <div className="soc-sheet">
                <label className="soc-row"><span className="soc-label">Para</span>
                  <select className="soc-select" style={{ width: 'auto' }} value={draft.to} onChange={(e) => keep({ ...draft, to: Number(e.target.value) })}>
                    {others.map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                  </select></label>
                <textarea className="soc-typed" value={draft.body} maxLength={4000} aria-label="Tu carta" onChange={(e) => keep({ ...draft, body: e.target.value })} />
                <div className="soc-row" style={{ justifyContent: 'space-between' }}>
                  <button type="button" className="soc-btn is-ghost is-small" onClick={() => setWriting(false)}>Guardar borrador</button>
                  <button type="submit" className="soc-btn is-wax is-small" disabled={busy || !draft.body.trim()}>Lacrar y enviar</button>
                </div>
              </div>
              <TypewriterBase />
            </form>
          ) : open ? (
            <article className="soc-sheet">
              <p className="soc-label">{open.sent ? `Para ${open.to}` : `De ${open.from}`} · {shortDate(open.createdAt)}</p>
              <p className="soc-letter-body">{open.body}</p>
              {sender && <button type="button" className="soc-btn is-small" onClick={() => write(sender.userId)}>Responder a {sender.name}</button>}
            </article>
          ) : (
            <img className="soc-prop soc-center-img" src="/sociedades/maquina.jpg" alt="" />
          )}
        </section>
      </div>
    </main>
  )
}
