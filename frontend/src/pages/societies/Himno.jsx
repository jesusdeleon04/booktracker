import { useCallback, useEffect, useRef, useState } from 'react'
import { fetchImage, societiesApi } from '../../lib/societies/api'
import { Head, shortDate, useSociety } from './shared'

const SOURCES = [['itunes', 'Catálogo'], ['spotify', 'Spotify'], ['apple', 'Apple Music'], ['mp3', 'Archivo MP3']]
const NAME = { itunes: 'iTunes', spotify: 'Spotify', apple: 'Apple Music', mp3: 'MP3' }
const MAX_MB = 4
const closes = (iso) => new Date(iso).toLocaleString('es', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })

/** An MP3 behind the login: fetched with the session only when somebody wants to hear it. */
function PrivateAudio({ src, title }) {
  const [url, setUrl] = useState(null)
  const [error, setError] = useState(null)
  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  if (url) return <audio className="soc-audio" controls autoPlay src={url} aria-label={title} />
  return (
    <>
      <button type="button" className="soc-btn is-ghost is-small" onClick={() => fetchImage(src).then(setUrl).catch(() => setError('No se pudo cargar el audio.'))}>Escuchar</button>
      {error && <span className="soc-error">{error}</span>}
    </>
  )
}

/** A song as a record sleeve: what it is, and how to hear it wherever it comes from. */
export function Record({ song, children }) {
  const [open, setOpen] = useState(false)
  const source = song.source_type || 'itunes'
  const cover = song.cover_url || song.artworkUrl
  return (
    <div className="soc-record">
      <div className="soc-record-top">
        <span className="soc-disc" aria-hidden="true">{cover && <img src={cover} alt="" referrerPolicy="no-referrer" />}</span>
        <span className="soc-record-name">
          <strong>{song.title}</strong>
          {song.artist && <span>{song.artist}</span>}
          <small>{NAME[source]}{song.sync_state && song.sync_state !== 'ok' ? ' · sin respaldar' : ''}</small>
        </span>
      </div>
      {song.audioUrl && <PrivateAudio src={song.audioUrl} title={song.title} />}
      {song.previewUrl && <audio className="soc-audio" controls preload="none" src={song.previewUrl} aria-label={`Vista previa de ${song.title}`} />}
      <div className="soc-row">
        {song.embedUrl && <button type="button" className="soc-btn is-ghost is-small" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Plegar reproductor' : 'Abrir reproductor'}</button>}
        {song.storeUrl && source !== 'itunes' && <a className="soc-link" href={song.storeUrl} target="_blank" rel="noopener noreferrer">Abrir en {NAME[source]}</a>}
      </div>
      {open && song.embedUrl && (
        <iframe className="soc-embed" src={song.embedUrl} title={`${NAME[source]}: ${song.title}`} height={source === 'apple' ? 175 : 152}
          loading="lazy" allow="encrypted-media; fullscreen" sandbox="allow-scripts allow-same-origin allow-popups allow-forms" />
      )}
      {children}
    </div>
  )
}

/** Proposing a song from any of the four places. */
function Proposer({ societyId, busy, run }) {
  const [source, setSource] = useState('itunes')
  const [term, setTerm] = useState('')
  const [found, setFound] = useState(null)
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [artist, setArtist] = useState('')
  const [file, setFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [problem, setProblem] = useState(null)
  const picker = useRef(null)
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview) }, [preview])
  const clear = () => { setUrl(''); setTitle(''); setArtist(''); setFile(null); setPreview(null); setFound(null); if (picker.current) picker.current.value = '' }
  const choose = (f) => {
    setProblem(null)
    if (f && (f.size > MAX_MB * 1024 * 1024 || !/\.mp3$/i.test(f.name))) {
      setProblem(`Elige un MP3 de hasta ${MAX_MB} MB.`)
      f = null
    }
    setFile(f || null)
    setPreview(f && URL.createObjectURL ? URL.createObjectURL(f) : null)
    if (f && !title) setTitle(f.name.replace(/\.mp3$/i, ''))
  }
  const submit = (e) => {
    e.preventDefault()
    run(async () => {
      if (source === 'mp3') await societiesApi.proposeAnthemFile(societyId, file, title, artist)
      else await societiesApi.proposeAnthemLink(societyId, { source, url, title, artist })
      clear()
    })
  }
  return (
    <div className="soc-parch soc-proposer">
      <div className="soc-row" role="group" aria-label="De dónde viene la canción">
        {SOURCES.map(([id, label]) => <button key={id} type="button" className="soc-tab" aria-pressed={source === id} onClick={() => { setSource(id); setProblem(null); clear() }}>{label}</button>)}
      </div>
      {source === 'itunes' ? (
        <>
          <form className="soc-row" onSubmit={(e) => { e.preventDefault(); societiesApi.searchSongs(term).then(setFound).catch((err) => setProblem(err.message)) }}>
            <input className="soc-input" style={{ flex: '1 1 180px' }} value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Buscar una canción" aria-label="Buscar una canción" />
            <button className="soc-btn is-small" type="submit" disabled={term.trim().length < 2}>Buscar</button>
          </form>
          {found && found.length === 0 && <p>No encontré canciones con eso.</p>}
          {found && found.length > 0 && (
            <div className="soc-grid">
              {found.map((s) => <Record key={s.id} song={s}><button type="button" className="soc-btn is-small" disabled={busy} onClick={() => run(() => societiesApi.proposeSong(societyId, s.id))}>Proponer</button></Record>)}
            </div>
          )}
        </>
      ) : (
        <form className="soc-stack" onSubmit={submit}>
          {source === 'mp3' ? (
            <>
            <input ref={picker} type="file" accept=".mp3,audio/mpeg" aria-label="Archivo MP3" onChange={(e) => choose(e.target.files[0])} />
            <small className="soc-muted">Solo MP3, de hasta {MAX_MB} MB.</small>
          </>
          ) : (
            <input className="soc-input" value={url} onChange={(e) => setUrl(e.target.value)} aria-label={`Enlace de ${NAME[source]}`}
              placeholder={source === 'spotify' ? 'Enlace o URI de la canción' : 'Enlace de la canción'} />
          )}
          <input className="soc-input" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} aria-label="Título" placeholder={source === 'mp3' ? 'Título' : 'Título (opcional)'} />
          <input className="soc-input" value={artist} maxLength={200} onChange={(e) => setArtist(e.target.value)} aria-label="Artista" placeholder="Artista (opcional)" />
          {preview && (
            <div>
              <audio className="soc-audio" controls src={preview} aria-label="Escuchar antes de proponer" />
              <p className="soc-note-small">Sin respaldar todavía. Se guarda al proponerlo.</p>
            </div>
          )}
          <button className="soc-btn is-small" type="submit" disabled={busy || (source === 'mp3' ? !file || !title.trim() : !url.trim())}>{busy ? 'Guardando…' : 'Proponer'}</button>
        </form>
      )}
      {problem && <p className="soc-error" role="alert">{problem}</p>}
    </div>
  )
}

/** El himno: un gramófono, una urna y los discos de antes. El voto es secreto. */
export default function Himno() {
  const { society, reload } = useSociety()
  const guardian = society.role !== 'member'
  const captain = society.role === 'captain'
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [days, setDays] = useState(3)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    try { setData(await societiesApi.ballot(society.id, 'anthem')) } catch (e) { setError(e.message) }
  }, [society.id])
  useEffect(() => { load() }, [load])
  const run = async (fn) => {
    setBusy(true)
    setError(null)
    try { await fn(); await load(); await reload() } catch (e) { setError(e.message) } finally { setBusy(false) }
  }
  const ballot = data?.ballot
  const tied = ballot?.status === 'tied'
  const top = ballot ? Math.max(0, ...ballot.proposals.map((p) => p.votes)) : 0
  return (
    <main className="soc-wrap">
      <Head title="Himno">La canción que suena cuando la sociedad se reúne. Una persona, un voto, en secreto; se puede cambiar hasta que cierre.</Head>
      {error && <p className="soc-error" role="alert">{error}</p>}
      <div className="soc-stage">
        <img className="soc-prop" src="/sociedades/gramofono.jpg" alt="" />
        <section className="soc-parch soc-clip" aria-label="Vigente">
          <p className="soc-label">Vigente</p>
          {society.anthem ? <Record song={society.anthem} /> : <p>Aún no tienen himno.</p>}
        </section>
      </div>

      <section className="soc-wood" aria-label="La urna">
        <h2 className="soc-plate">Urna</h2>
        {!ballot && guardian && (
          <div className="soc-row soc-center">
            <label className="soc-row"><span>Duración</span>
              <select className="soc-select" style={{ width: 'auto' }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
                {[1, 2, 3, 5, 7].map((d) => <option key={d} value={d}>{d} {d === 1 ? 'día' : 'días'}</option>)}
              </select></label>
            <button type="button" className="soc-btn" disabled={busy} onClick={() => run(() => societiesApi.openBallot(society.id, 'anthem', days))}>Abrir la votación del himno</button>
          </div>
        )}
        {!ballot && !guardian && <p className="soc-center">No hay una votación abierta. Un Guardián puede abrirla.</p>}
        {ballot && (
          <>
            <p className="soc-label soc-center">{tied ? 'Empate: el Capitán decide' : `Cierra el ${closes(ballot.closesAt)} · ${ballot.totalVotes} ${ballot.totalVotes === 1 ? 'voto' : 'votos'}`}</p>
            {!tied && <Proposer societyId={society.id} busy={busy} run={run} />}
            {ballot.proposals.length === 0 && <p className="soc-center">Aún no hay propuestas.</p>}
            <div className="soc-grid">
              {ballot.proposals.map((p) => (
                <article key={p.id} className="soc-parch">
                  <Record song={p.song}>
                    <div className="soc-bar" aria-hidden="true"><i style={{ width: `${ballot.totalVotes ? (p.votes / ballot.totalVotes) * 100 : 0}%` }} /></div>
                    <div className="soc-row" style={{ justifyContent: 'space-between' }}>
                      <span className="soc-label">{p.votes} {p.votes === 1 ? 'voto' : 'votos'}</span>
                      {!tied && <button type="button" className={`soc-btn is-small${p.mine ? '' : ' is-ghost'}`} aria-pressed={p.mine} disabled={busy} onClick={() => run(() => societiesApi.vote(society.id, 'anthem', p.id))}>{p.mine ? 'Tu voto' : 'Votar'}</button>}
                      {tied && captain && p.votes === top && <button type="button" className="soc-btn is-small" disabled={busy} onClick={() => run(() => societiesApi.resolveTie(society.id, 'anthem', p.id))}>Elegir esta</button>}
                      {!tied && guardian && <button type="button" className="soc-btn is-ghost is-small" disabled={busy} onClick={() => run(() => societiesApi.removeProposal(society.id, 'anthem', p.id))}>Retirar</button>}
                    </div>
                  </Record>
                </article>
              ))}
            </div>
            {guardian && !tied && <div className="soc-center" style={{ marginTop: 16 }}><button type="button" className="soc-btn is-quiet" disabled={busy} onClick={() => run(() => societiesApi.closeBallot(society.id, 'anthem'))}>Cerrar la votación ahora</button></div>}
          </>
        )}
      </section>

      <section aria-label="Himnos antiguos" style={{ marginTop: 26 }}>
        <h2 className="soc-title" style={{ fontSize: 26 }}>Himnos antiguos</h2>
        {data && data.history.length === 0 && <p className="soc-muted">Todavía no se ha elegido ninguno.</p>}
        <div className="soc-grid">
          {(data?.history || []).map((h, i) => (
            <article key={i} className="soc-parch"><Record song={h.song}><span className="soc-label">{shortDate(h.closedAt)}</span></Record></article>
          ))}
        </div>
      </section>
    </main>
  )
}
