import { useCallback, useEffect, useState } from 'react'
import { societiesApi } from '../../lib/societies/api'
import { AuthImg, useSociety } from './shared'

const COPY = {
  anthem: { screen: 10, title: 'Himno', none: 'Aún no tienen himno.', pick: 'La canción que suena cuando la sociedad se reúne.', open: 'Abrir la votación del himno' },
  emblem: { screen: 11, title: 'Escudo o bandera', none: 'Aún no tienen escudo.', pick: 'La imagen que representa a la sociedad en toda la app.', open: 'Abrir la votación del escudo' },
}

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

function Song({ song, children }) {
  return (
    <div>
      {song.artworkUrl && <img className="soc-art" src={song.artworkUrl} alt="" referrerPolicy="no-referrer" />}
      <strong className="soc-title" style={{ fontSize: 20, display: 'block' }}>{song.title}</strong>
      <span className="soc-muted">{song.artist}</span>
      {song.previewUrl && <audio controls preload="none" src={song.previewUrl} style={{ width: '100%', marginTop: 8 }} aria-label={`Vista previa de ${song.title}`} />}
      {children}
    </div>
  )
}

/** Pantallas 10 y 11 · Himno y escudo: se propone, se vota en secreto y gana la mayoría. */
export default function Votacion({ kind }) {
  const { society, reload } = useSociety()
  const copy = COPY[kind]
  const guardian = society.role !== 'member'
  const captain = society.role === 'captain'
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [days, setDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const [term, setTerm] = useState('')
  const [found, setFound] = useState(null)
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
  const search = async (e) => {
    e.preventDefault()
    setError(null)
    try { setFound(await societiesApi.searchSongs(term)) } catch (err) { setError(err.message) }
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
      <p className="soc-kicker">Pantalla {copy.screen}</p>
      <h1 className="soc-title" style={{ fontSize: 'clamp(2rem, 6vw, 3rem)' }}>{copy.title}</h1>
      <p className="soc-muted">{copy.pick} Una persona, un voto, en secreto; se puede cambiar hasta que cierre.</p>
      {error && <p className="soc-error" role="alert">{error}</p>}

      <section className="soc-card" style={{ margin: '18px 0' }} aria-label="Vigente">
        <p className="soc-kicker">Vigente</p>
        {kind === 'anthem' && (society.anthem ? <div style={{ maxWidth: 280 }}><Song song={society.anthem} /></div> : <p className="soc-muted">{copy.none}</p>)}
        {kind === 'emblem' && (society.emblem ? <AuthImg src={society.emblem} alt={`Escudo de ${society.name}`} style={{ width: 160, height: 160, objectFit: 'cover', borderRadius: 14 }} /> : <p className="soc-muted">{copy.none}</p>)}
      </section>

      {!ballot && guardian && (
        <div className="soc-row">
          <label className="soc-row"><span className="soc-muted">Duración</span>
            <select className="soc-select" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
              {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} {d === 1 ? 'día' : 'días'}</option>)}
            </select></label>
          <button className="soc-btn" disabled={busy} onClick={() => run(() => societiesApi.openBallot(society.id, kind, days))}>{copy.open}</button>
        </div>
      )}
      {!ballot && !guardian && <p className="soc-muted">No hay una votación abierta. Un Guardián puede abrirla.</p>}

      {ballot && (
        <>
          <p className="soc-mono" style={{ fontSize: 13 }}>
            {tied ? 'EMPATE: el Capitán decide entre las propuestas empatadas.' : `Cierra el ${fmtDate(ballot.closesAt)} · ${ballot.totalVotes} ${ballot.totalVotes === 1 ? 'voto' : 'votos'}`}
          </p>
          {!tied && kind === 'anthem' && (
            <div className="soc-card" style={{ margin: '12px 0' }}>
              <form className="soc-row" onSubmit={search}>
                <input className="soc-input" style={{ maxWidth: 320 }} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar una canción" aria-label="Buscar una canción" />
                <button className="soc-btn is-small" type="submit" disabled={term.trim().length < 2}>Buscar</button>
              </form>
              {found && found.length === 0 && <p className="soc-muted">No encontré canciones con eso.</p>}
              {found && found.length > 0 && (
                <div className="soc-grid">
                  {found.map((s) => <Song key={s.id} song={s}><button className="soc-btn is-ghost is-small" style={{ marginTop: 8 }} disabled={busy} onClick={() => run(() => societiesApi.proposeSong(society.id, s.id))}>Proponer</button></Song>)}
                </div>
              )}
            </div>
          )}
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
                {kind === 'anthem' ? <Song song={p.song} /> : (
                  <><AuthImg className="soc-art" src={p.image} alt={p.caption || 'Propuesta de escudo'} />{p.caption && <p style={{ margin: 0 }}>{p.caption}</p>}</>
                )}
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
          <h2 className="soc-title" style={{ fontSize: 24 }}>{kind === 'anthem' ? 'Himnos antiguos' : 'Escudos anteriores'}</h2>
          <ul className="soc-list">
            {data.history.map((h, i) => (
              <li key={i} className="soc-item">
                {h.song ? <span>{h.song.title} · <span className="soc-muted">{h.song.artist}</span></span> : <AuthImg src={h.image} alt="Escudo anterior" style={{ width: 56, height: 56, borderRadius: 10, objectFit: 'cover' }} />}
                <span className="soc-muted soc-mono" style={{ fontSize: 12 }}>{fmtDate(h.closedAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  )
}
