import { useEffect, useState } from 'react'
import { Spinner } from '../../ui/Bits'
import { lastWordAt } from '../../../lib/proofread/rhyme'
import { rhymesFor, synonymsFor } from '../../../lib/proofread/spell'
import { caseLike } from '../../../lib/findReplace'
import { rhymes as copy, synonyms as synCopy } from '../../../lib/copy'

const FIRST = 18

function Group({ title, hint, words, onPick }) {
  const [all, setAll] = useState(false)
  useEffect(() => setAll(false), [words])
  if (!words.length) return null
  return (
    <section className="mt-3">
      <h3 className="kicker">
        {title} · {words.length}
      </h3>
      <p className="mb-1.5 text-xs text-ink-3">{hint}</p>
      <div className="flex flex-wrap gap-1.5">
        {(all ? words : words.slice(0, FIRST)).map((w) => (
          <button key={w} type="button" className="btn btn-sm proof-touch" onClick={() => onPick(w)} aria-label={copy.copy(w)}>
            {w}
          </button>
        ))}
        {!all && words.length > FIRST && (
          <button type="button" className="btn btn-ghost btn-sm proof-touch" onClick={() => setAll(true)}>
            {copy.more}
          </button>
        )}
      </div>
    </section>
  )
}

/** Synonyms of what is selected. Picking one puts it in place of the selection: only then does the text change. */
function Synonyms({ text, start, end, onReplace }) {
  // the letters of the selection, without the spaces and signs caught with them
  const raw = text.slice(start, end)
  const word = raw.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '')
  const usable = word.length > 1 && !word.includes('\n') && word.split(/\s+/).length <= 4
  const [found, setFound] = useState(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    if (!usable) return
    let live = true
    setFailed(false)
    synonymsFor(word)
      .then((r) => live && setFound(r))
      .catch(() => live && setFailed(true))
    return () => {
      live = false
    }
  }, [word, usable])

  const replace = (s) => {
    const at = start + raw.indexOf(word)
    const next = caseLike(word, s)
    onReplace(text.slice(0, at) + next + text.slice(at + word.length), at + next.length)
  }
  const ready = found && found.word === word

  return (
    <div className="proof-item is-style">
      <h3 className="font-display text-xl">{synCopy.title(usable ? word : '')}</h3>
      <span className="proof-method">{synCopy.method}</span>
      {!usable ? (
        <p className="mt-1 text-sm text-ink-2">{synCopy.select}</p>
      ) : failed ? (
        <p className="mt-1 text-sm text-ink-2">{synCopy.failed}</p>
      ) : !ready ? (
        <p className="mt-1 inline-flex items-center gap-1.5 text-sm text-ink-2">
          <Spinner size={12} /> {synCopy.loading}
        </p>
      ) : !found.senses.length ? (
        <p className="mt-1 text-sm text-ink-2">{synCopy.none}</p>
      ) : (
        <>
          <p className="mt-1 text-xs text-ink-2">{found.plural ? synCopy.singular(found.entry) : synCopy.hint}</p>
          {found.senses.map((list, i) => (
            <div key={i} className="mt-2 flex flex-wrap gap-1.5 border-t border-line pt-2">
              {list.map((s) => (
                <button key={s} type="button" className="btn btn-sm proof-touch" onClick={() => replace(s)} aria-label={synCopy.replace(word, s)}>
                  {s}
                </button>
              ))}
            </div>
          ))}
        </>
      )}
      <p className="mt-2 text-[11px] text-ink-3">{synCopy.credit}</p>
    </div>
  )
}

/** Rhymes for the verse under the caret, found on this device. Picking one copies it: the poem is not touched. */
export default function PoetryHelp({ text, caret, end, onReplace }) {
  const word = lastWordAt(text, caret)
  const [found, setFound] = useState(null)
  const [failed, setFailed] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => {
    if (!word) return setFound(null)
    let live = true
    const t = setTimeout(() => {
      rhymesFor(word)
        .then((r) => live && (setFound(r), setFailed(false)))
        .catch(() => live && setFailed(true))
    }, 250)
    setNote('')
    return () => {
      live = false
      clearTimeout(t)
    }
  }, [word])

  const pick = async (w) => {
    await navigator.clipboard?.writeText(w).catch(() => {})
    setNote(copy.copied(w))
  }
  const ready = found && found.word === word

  // with something selected its synonyms come first; otherwise the rhymes do
  const selected = end > caret
  const words = <Synonyms text={text} start={caret} end={selected ? end : caret} onReplace={onReplace} />
  return (
    <>
    {selected && words}
    <div className="proof-item is-style">
      <h3 className="font-display text-xl">{copy.title(word)}</h3>
      <span className="proof-method">{copy.method}</span>
      <p className="text-xs text-ink-2">{copy.hint}</p>
      <p className="min-h-5 text-xs text-sage" role="status" aria-live="polite">
        {note}
      </p>
      {!word ? (
        <p className="text-sm text-ink-2">{copy.empty}</p>
      ) : failed ? (
        <p className="text-sm text-ink-2">{copy.failed}</p>
      ) : !ready ? (
        <p className="inline-flex items-center gap-1.5 text-sm text-ink-2">
          <Spinner size={12} /> {copy.loading}
        </p>
      ) : (
        <>
          {!found.consonant.length && !found.assonant.length && <p className="text-sm text-ink-2">{copy.none}</p>}
          <Group title={copy.consonant} hint={copy.consonantHint} words={found.consonant} onPick={pick} />
          <Group title={copy.assonant} hint={copy.assonantHint} words={found.assonant} onPick={pick} />
        </>
      )}
    </div>
    {!selected && words}
    </>
  )
}
