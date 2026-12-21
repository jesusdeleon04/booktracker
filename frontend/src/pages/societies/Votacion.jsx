import { useCallback, useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { AuthImg, Head, useSociety } from './shared'

const fmtDate = (iso) => new Date(iso).toLocaleString('es', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** Reduces an image in the browser to a square-ish WebP of at most 512 px (the server only takes up to 300 KB). */
async function shrink(file) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, 512 / Math.max(bmp.width, bmp.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bmp.width * scale)
  canvas.height = Math.round(bmp.height * scale)
  canvas.getContext('2d').drawImage(bmp, 0, 0, canvas.width, canvas.height)
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('No se pudo preparar la imagen.'))), 'image/webp', 0.86))
}

/** Escudo o bandera: se propone, se vota en secreto y gana la mayoría. (El himno vive en Himno.jsx.) */
export default function Votacion() {
  const kind = 'emblem'
  const { society, reload } = useSociety()
  const guardian = society.role !== 'member'
  const captain = society.role === 'captain'
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [days, setDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const [caption, setCaption] = useState('')

  const load = useCallback(async () => {
    try { setData(await societiesApi.ballot(society.id, kind)); setError(null) } catch (e) { setError(e.message) }
  }, [society.id, kind])
  useEffect(() => { load() }, [load])

  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try { await fn(); await load(); await reload() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const upload = async (file) => {
    if (!file) return
    await run(async () => { await societiesApi.proposeEmblem(society.id, await shrink(file), caption); setCaption('') })
  }

  const ballot = data?.ballot
  const tied = ballot?.status === 'tied'
  const top = ballot ? Math.max(0, ...ballot.proposals.map((p) => p.votes)) : 0
  return (
    <main className="soc-wrap">
      <Head title="Escudo o bandera">La imagen que representa a la sociedad. Una persona, un voto, en secreto; se puede cambiar hasta que cierre.</Head>
      {error && <p className="soc-error" role="alert">{error}</p>}

      <section className="soc-card" style={{ margin: '18px 0' }} aria-label="Vigente">
        <p className="soc-kicker">Vigente</p>
        {kind === 'emblem' && (society.emblem ? <AuthImg src={society.emblem} alt={`Escudo de ${society.name}`} style={{ width: 160, height: 160, objectFit: 'cover', borderRadius: 14 }} /> : <p className="soc-muted">Aún no tienen escudo.</p>)}
      </section>

      {!ballot && guardian && (
        <div className="soc-row">
          <label className="soc-row"><span className="soc-muted">Duración</span>
            <select className="soc-select" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} {d === 1 ? 'día' : 'días'}</option>)}
            </select></label>
          <button className="soc-btn" disabled={busy} onClick={() => run(() => societiesApi.openBallot(society.id, kind, days))}>Abrir la votación del escudo</button>
        </div>
      )}
      {!ballot && !guardian && <p className="soc-muted">No hay una votación abierta. Un Guardián puede abrirla.</p>}

      {ballot && (
        <>
          <p className="soc-mono" style={{ fontSize: 13 }}>
            {tied ? 'EMPATE: el Capitán decide entre las propuestas empatadas.' : `Cierra el ${fmtDate(ballot.closesAt)} · ${ballot.totalVotes} ${ballot.totalVotes === 1 ? 'voto' : 'votos'}`}
          </p>
          {!tied && kind === 'emblem' && (
            <div className="soc-card" style={{ margin: '12px 0' }}>
              <label className="soc-field"><span>Proponer una imagen (JPG, PNG o WebP)</span>
                <input className="soc-input" value={caption} maxLength={120} onChange={(e) => setCaption(e.target.value)} placeholder="Una frase sobre este escudo (opcional)" /></label>
              <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={(e) => { upload(e.target.files[0]); e.target.value = '' }} aria-label="Subir imagen del escudo" />
            </div>
          )}
          {ballot.proposals.length === 0 && <p className="soc-muted">Aún no hay propuestas.</p>}
          <div className="soc-grid">
            {ballot.proposals.map((p) => (
              <article key={p.id} className={`soc-entry${p.winner ? ' is-winner' : ''}`}>
                <AuthImg className="soc-art" src={p.image} alt={p.caption || 'Propuesta de escudo'} />{p.caption && <p style={{ margin: 0 }}>{p.caption}</p>}
                <div className="soc-bar" aria-hidden="true"><i style={{ width: `${ballot.totalVotes ? (p.votes / ballot.totalVotes) * 100 : 0}%` }} /></div>
                <div className="soc-row" style={{ justifyContent: 'space-between' }}>
                  <span className="soc-mono" style={{ fontSize: 13 }}>{p.votes} {p.votes === 1 ? 'voto' : 'votos'}</span>
                  {!tied && <button className={`soc-btn is-small${p.mine ? '' : ' is-ghost'}`} aria-pressed={p.mine} disabled={busy} onClick={() => run(() => societiesApi.vote(society.id, kind, p.id))}>{p.mine ? 'Tu voto' : 'Votar'}</button>}
                  {tied && captain && p.votes === top && <button className="soc-btn is-small" disabled={busy} onClick={() => run(() => societiesApi.resolveTie(society.id, kind, p.id))}>Elegir esta</button>}
                  {!tied && guardian && <button className="soc-btn is-quiet is-small" disabled={busy} onClick={() => run(() => societiesApi.removeProposal(society.id, kind, p.id))}>Retirar</button>}
                </div>
              </article>
            ))}
          </div>
          {guardian && !tied && <div style={{ marginTop: 18 }}><button className="soc-btn is-quiet" disabled={busy} onClick={() => run(() => societiesApi.closeBallot(society.id, kind))}>Cerrar la votación ahora</button></div>}
        </>
      )}

      {data?.history?.length > 0 && (
        <section style={{ marginTop: 28 }} aria-label="Elegidos antes">
          <h2 className="soc-title" style={{ fontSize: 24 }}>Escudos anteriores</h2>
          <ul className="soc-list">
            {data.history.map((h, i) => (
              <li key={i} className="soc-item">
                <AuthImg src={h.image} alt="Escudo anterior" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} />
                <span className="soc-muted soc-mono" style={{ fontSize: 12 }}>{fmtDate(h.closedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
