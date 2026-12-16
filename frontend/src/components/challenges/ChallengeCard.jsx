import { useState } from 'react'
import { Link } from 'react-router'
import { BookMarked, Cog, Compass, Eye, Feather, Flame, Handshake, PenLine } from 'lucide-react'
import { challenges as copy } from '../../lib/copy'
import { sealDate } from '../../lib/challenges'
import Stamp from './Stamp'
import Relic, { Laurel, relicFor } from './Relics'

/** El medallón de bronce de cada rama. */
const MEDALS = { constancia: Flame, exploracion: Compass, mirada: Eye, cuaderno: Feather, compartir: Handshake }

/** Pips of progress: one small square per step (up to 7; beyond that the number says it). */
function Pips({ count, goal }) {
  if (goal > 7) return null
  return (
    <span className="inline-flex gap-1" aria-hidden="true">
      {Array.from({ length: goal }, (_, i) => (
        <span
          key={i}
          className="h-1.5 w-4 rounded-[2px] border border-line-strong"
          style={i < count ? { background: 'var(--accent)', borderColor: 'var(--accent)' } : undefined}
        />
      ))}
    </span>
  )
}

/**
 * El altar de un reto: la reliquia sobre su pedestal de mármol, la cinta de origen
 * en el friso y la placa de bronce con la inscripción y las acciones.
 */
export default function ChallengeCard({ challenge: c, books, busy, onAct }) {
  const [panel, setPanel] = useState(null) // since | mark | reset
  const [note, setNote] = useState('')
  const [bookId, setBookId] = useState('')
  const needsBook = c.key === 'eco-entre-mundos'
  const manual = c.kind === 'manual'
  const live = c.state === 'active' || c.state === 'paused'
  const done = c.state === 'done'
  const close = () => {
    setPanel(null)
    setNote('')
    setBookId('')
  }
  const act = async (name, body) => {
    const ok = await onAct(c, name, body)
    if (ok !== false) close()
  }

  const accept = () => (manual ? act('start') : setPanel('since'))
  const marks = c.marks || []
  const titleOf = (id) => books.find((b) => b.id === id)?.title

  const Medal = MEDALS[c.branch] || BookMarked
  const Origin = manual ? PenLine : Cog
  const relic = relicFor(c)

  return (
    <article className="sx-altar" aria-label={c.title} data-state={c.state || 'available'}>
      <div className="sx-relic">
        <svg className="sx-wreath" viewBox="0 0 240 130" aria-hidden="true" focusable="false">
          <Laurel x={44} y={126} />
          <Laurel x={196} y={126} flip />
        </svg>
        <Relic name={relic} />
        {done && (
          <div className="sx-seal">
            <Stamp title={c.title} cycles={c.cycles} size={76} label={copy.stamp} />
          </div>
        )}
      </div>
      <div className="sx-cap" aria-hidden="true" />

      <div className="sx-body">
        <p className="sx-ribbon">
          <Origin size={12} aria-hidden="true" />
          {manual ? copy.kind.manual : copy.kind.auto}
        </p>
        <span className="sx-medal" aria-hidden="true">
          <Medal size={22} strokeWidth={1.6} />
        </span>
        <div className="sx-plaque">
          <h3 className="sx-title">{c.title}</h3>
          <p className="sx-blurb">{c.blurb}</p>

          {live && (
            <div className="flex items-center gap-3">
              <Pips count={c.count} goal={c.goal} />
              <span className="sx-note">{copy.progress(c.count, c.goal)}</span>
            </div>
          )}
          {!done && c.cycles > 0 && <p className="sx-note">{copy.cycles(c.cycles)}</p>}
          {done && c.completedAt && <p className="sx-note">{copy.sealedOn(sealDate(c.completedAt))}</p>}
          {c.detail && live && <p className="text-xs text-ink-3">{c.detail}</p>}

          {live && c.evidence?.length > 0 && (
            <div>
              <p className="kicker mb-1">{copy.evidenceTitle}</p>
              <ul className="space-y-0.5 text-sm text-ink-2">
                {c.evidence.map((e, i) => (
                  <li key={`${e.bookId}-${i}`}>
                    {e.title ? <Link to={`/libro/${e.bookId}`} className="underline decoration-line-strong underline-offset-4 hover:text-ink">{e.title}</Link> : titleOf(e.bookId)}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {live && manual && marks.length > 0 && (
            <div>
              <p className="kicker mb-1">{copy.marksTitle}</p>
              <ol className="space-y-1 text-sm text-ink-2">
                {marks.map((m, i) => (
                  <li key={m.at + i} className="flex items-start justify-between gap-2">
                    <span>
                      {m.note || sealDate(m.at)}
                      {m.bookId && titleOf(m.bookId) ? <span className="text-ink-3"> · {titleOf(m.bookId)}</span> : null}
                    </span>
                    <button
                      className="shrink-0 text-xs text-ink-3 underline underline-offset-4 hover:text-ink"
                      disabled={busy}
                      onClick={() => act('unmark', i)}
                      aria-label={`${copy.removeMark} (${i + 1})`}
                    >
                      {copy.removeMark}
                    </button>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {panel === 'since' && (
            <div className="sx-panel" role="group" aria-label={copy.sinceTitle}>
              <p className="kicker mb-1">{copy.sinceTitle}</p>
              <p className="mb-3 text-xs text-ink-3">{copy.sinceHint}</p>
              <div className="flex flex-wrap gap-2">
                <button className="sx-btn" disabled={busy} onClick={() => act('start', { since: 'today' })}>
                  {copy.sinceToday}
                </button>
                <button className="sx-btn" disabled={busy} onClick={() => act('start', { since: 'history' })}>
                  {copy.sinceHistory(c.historyCount || 0)}
                </button>
                <button className="sx-btn sx-btn-quiet" onClick={close}>{copy.cancel}</button>
              </div>
            </div>
          )}

          {panel === 'mark' && (
            <form
              className="sx-panel space-y-2"
              onSubmit={(e) => {
                e.preventDefault()
                if (needsBook && !bookId) return
                act('mark', { note: note.trim() || undefined, bookId: bookId ? Number(bookId) : undefined })
              }}
            >
              <label className="block text-xs text-ink-3">
                {copy.noteLabel}
                <textarea className="field mt-1" rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} />
              </label>
              <label className="block text-xs text-ink-3">
                {needsBook ? copy.bookRequired : copy.bookLabel}
                <select className="field mt-1" value={bookId} onChange={(e) => setBookId(e.target.value)} required={needsBook}>
                  <option value="">{copy.bookNone}</option>
                  {books.map((b) => (
                    <option key={b.id} value={b.id}>{b.title}</option>
                  ))}
                </select>
              </label>
              <div className="flex gap-2">
                <button type="submit" className="sx-btn" disabled={busy}>{copy.save}</button>
                <button type="button" className="sx-btn sx-btn-quiet" onClick={close}>{copy.cancel}</button>
              </div>
            </form>
          )}

          {panel === 'reset' && (
            <div className="sx-panel" role="group" aria-label={copy.reset}>
              <p className="mb-3 text-xs text-ink-3">{copy.resetConfirm}</p>
              <div className="flex flex-wrap gap-2">
                <button className="sx-btn" disabled={busy} onClick={() => (manual ? act('reset', {}) : setPanel('since-reset'))}>
                  {copy.resetConfirmYes}
                </button>
                <button className="sx-btn sx-btn-quiet" onClick={close}>{copy.cancel}</button>
              </div>
            </div>
          )}

          {panel === 'since-reset' && (
            <div className="sx-panel" role="group" aria-label={copy.sinceTitle}>
              <p className="kicker mb-2">{copy.sinceTitle}</p>
              <div className="flex flex-wrap gap-2">
                <button className="sx-btn" disabled={busy} onClick={() => act('reset', { since: 'today' })}>{copy.sinceToday}</button>
                <button className="sx-btn" disabled={busy} onClick={() => act('reset', { since: 'history' })}>{copy.sinceHistory(0)}</button>
                <button className="sx-btn sx-btn-quiet" onClick={close}>{copy.cancel}</button>
              </div>
            </div>
          )}
        </div>

        {!panel && (
          <div className="sx-actions">
            {!c.state && (
              <button className="sx-btn" disabled={busy} onClick={accept}>{copy.accept}</button>
            )}
            {c.state === 'active' && manual && (
              <button className="sx-btn" disabled={busy} onClick={() => setPanel('mark')}>{copy.mark}</button>
            )}
            {c.state === 'active' && (
              <button className="sx-btn sx-btn-quiet" disabled={busy} onClick={() => act('pause')}>{copy.pause}</button>
            )}
            {c.state === 'paused' && (
              <button className="sx-btn" disabled={busy} onClick={() => act('resume')}>{copy.resume}</button>
            )}
            {live && (
              <button className="sx-btn sx-btn-quiet" disabled={busy} onClick={() => setPanel('reset')}>{copy.reset}</button>
            )}
            {done && (
              <button className="sx-btn sx-btn-quiet" disabled={busy} onClick={() => setPanel('reset')}>{copy.replay}</button>
            )}
          </div>
        )}
      </div>
      <div className="sx-base" aria-hidden="true" />
    </article>
  )
}
