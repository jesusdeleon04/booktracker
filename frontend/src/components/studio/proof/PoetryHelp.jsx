import { useEffect, useState } from 'react'
import { Spinner } from '../../ui/Bits'
import { lastWordAt } from '../../../lib/proofread/rhyme'
import { rhymesFor } from '../../../lib/proofread/spell'
import { rhymes as copy } from '../../../lib/copy'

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

/** Rhymes for the verse under the caret, found on this device. Picking one copies it: the poem is not touched. */
export default function PoetryHelp({ text, caret }) {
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

  return (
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
  )
}
