import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Images, RotateCcw, Trash2 } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Spinner } from '../ui/Bits'
import { SpineFace, spineStyle } from './BookShelf'
import { CATEGORY_COLORS, prepareImage, studioApi } from '../../lib/studio'
import { finishOf, parseHex, spineText, thumbUrl } from '../../lib/shelf'
import { look as copy } from '../../lib/copy'
import { useStudio } from '../../store/useStudio'
import { useStore } from '../../store/useStore'

/**
 * Personalise a book's cover: colour of the spine, an image, the ink and the framing.
 * It reads and writes the same data wherever it is opened from (the shelf, the book manager, the book sheet).
 */
export default function BookLook({ open, onClose, bookId }) {
  const category = useStudio((s) => s.categories.find((c) => c.id === bookId))
  const extra = useStudio((s) => s.shelf.find((b) => b.id === bookId))
  const images = useStudio((s) => s.images)
  const loadImages = useStudio((s) => s.loadImages)
  const addImage = useStudio((s) => s.addImage)
  const setBookLook = useStudio((s) => s.setBookLook)
  const updateCategory = useStudio((s) => s.updateCategory)
  const toast = useStore((s) => s.toast)

  const book = category && { ...category, ...extra, color: category.color }
  const [draft, setDraft] = useState(null)
  const [defaultColor, setDefaultColor] = useState(null)
  const [pickImage, setPickImage] = useState(false)
  const [busy, setBusy] = useState(false)
  const input = useRef(null)

  useEffect(() => {
    if (!open || !category) return
    setDraft({
      name: category.name,
      color: category.color,
      text: extra?.look?.text || 'auto',
      crop: { x: extra?.look?.crop?.x ?? 0.5, y: extra?.look?.crop?.y ?? 0.5 },
      image: extra?.cover || null,
      reset: false,
    })
    setPickImage(false)
    studioApi.look(bookId).then((r) => setDefaultColor(r.defaultColor)).catch(() => {})
    if (images === null) loadImages()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, bookId])

  if (!book || !draft) return <Dialog open={false} onClose={onClose} />

  const finish = finishOf(book.edition)
  const ink = spineText(draft.color, finish, draft.text)
  const preview = { ...book, color: draft.color, cover: draft.image, look: { text: draft.text, crop: draft.crop } }
  const patch = (changes) => setDraft((d) => ({ ...d, ...changes, reset: false }))

  const upload = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const prepared = await prepareImage(file)
      const img = await studioApi.uploadImage(prepared.blob, prepared)
      addImage(img)
      patch({ image: { id: img.id, url: img.url } })
      setPickImage(false)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const reset = () =>
    setDraft({ name: draft.name, color: defaultColor || draft.color, text: 'auto', crop: { x: 0.5, y: 0.5 }, image: null, reset: true })

  const save = async () => {
    const was = { color: category.color, text: extra?.look?.text || 'auto', x: extra?.look?.crop?.x ?? 0.5, y: extra?.look?.crop?.y ?? 0.5, image: extra?.cover?.id || null }
    const body = {}
    if (draft.reset) body.reset = true
    else {
      if (draft.color.toLowerCase() !== (was.color || '').toLowerCase()) body.color = draft.color
      if (draft.text !== was.text) body.text = draft.text
      if (draft.crop.x !== was.x || draft.crop.y !== was.y) body.crop = draft.crop
      if ((draft.image?.id || null) !== was.image) body.coverImageId = draft.image?.id || null
    }
    const name = draft.name.trim()
    const renamed = name && name !== category.name
    if (!name) return toast(copy.nameEmpty, { tone: 'error' })
    if (Object.keys(body).length === 0 && !renamed) return onClose()
    setBusy(true)
    const named = renamed ? await updateCategory(bookId, { name }) : true
    const res = named && Object.keys(body).length ? await setBookLook(bookId, body) : named
    setBusy(false)
    if (res) {
      toast(copy.saved, { tone: 'success' })
      onClose()
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={copy.title(book.name)}
      width="max-w-2xl"
      footer={
        <>
          <button type="button" className="btn btn-ghost mr-auto" onClick={reset}>
            <RotateCcw size={15} aria-hidden="true" /> {copy.reset}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            {copy.cancel}
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={busy}>
            {copy.save}
          </button>
        </>
      }
    >
      <div className="look-grid">
        <div className="look-preview" aria-label={copy.preview} role="group">
          <div className={`spine spine-${finish}`} style={spineStyle(preview, 1.3)} aria-hidden="true">
            <SpineFace book={preview} />
          </div>
          <p className="look-hint">{copy.preview}</p>
        </div>

        <div className="min-w-0 space-y-5">
          <label className="block">
            <span className="kicker mb-2 block">{copy.bookName}</span>
            <input className="field w-full" value={draft.name} maxLength={120} onChange={(e) => patch({ name: e.target.value })} />
          </label>
          <fieldset>
            <legend className="kicker mb-2">{copy.color}</legend>
            <div className="flex flex-wrap items-center gap-2">
              {CATEGORY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className="look-swatch"
                  style={{ background: c }}
                  aria-label={copy.colorName(c)}
                  aria-pressed={draft.color.toLowerCase() === c.toLowerCase()}
                  onClick={() => patch({ color: c })}
                />
              ))}
              <label className="look-swatch look-swatch-free" title={copy.colorCustom}>
                <span className="sr-only">{copy.colorCustom}</span>
                <input
                  type="color"
                  value={parseHex(draft.color) ? draft.color.slice(0, 7) : '#8c7964'}
                  onChange={(e) => patch({ color: e.target.value.toUpperCase() })}
                />
              </label>
            </div>
          </fieldset>

          <fieldset>
            <legend className="kicker mb-2">{copy.ink}</legend>
            <div className="flex flex-wrap gap-1.5">
              {['auto', 'light', 'dark'].map((k) => (
                <button key={k} type="button" className="chip" data-active={draft.text === k} aria-pressed={draft.text === k} onClick={() => patch({ text: k })}>
                  {copy.inks[k]}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-ink-2" aria-live="polite">
              {draft.image ? copy.inkOnImage : ink.ok ? copy.inkNote(ink.ink, ink.ratio) : copy.inkWarn(ink.ratio)}
            </p>
            {!draft.image && ink.warn && ink.alternative && (
              <button type="button" className="btn btn-sm mt-2" onClick={() => patch({ text: ink.alternative })}>
                {copy.inkUse(ink.alternative)}
              </button>
            )}
          </fieldset>

          <fieldset>
            <legend className="kicker mb-2">{copy.image}</legend>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-sm" onClick={() => input.current?.click()} disabled={busy}>
                {busy ? <Spinner size={14} /> : <ImagePlus size={14} aria-hidden="true" />} {copy.upload}
              </button>
              <button type="button" className="btn btn-sm" aria-expanded={pickImage} onClick={() => setPickImage(!pickImage)}>
                <Images size={14} aria-hidden="true" /> {copy.library}
              </button>
              {draft.image && (
                <button type="button" className="btn btn-sm btn-ghost" onClick={() => patch({ image: null })}>
                  <Trash2 size={14} aria-hidden="true" /> {copy.remove}
                </button>
              )}
              <input ref={input} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} />
            </div>
            {pickImage && (
              <div className="mt-3">
                {images === null ? (
                  <Spinner size={18} />
                ) : images.length === 0 ? (
                  <p className="text-sm text-ink-2">{copy.libraryEmpty}</p>
                ) : (
                  <ul className="look-library">
                    {images.map((img) => (
                      <li key={img.id}>
                        <button
                          type="button"
                          className="look-thumb"
                          aria-label={copy.useImage}
                          aria-pressed={draft.image?.id === img.id}
                          onClick={() => {
                            patch({ image: { id: img.id, url: img.url } })
                            setPickImage(false)
                          }}
                        >
                          <img src={thumbUrl(img.url)} alt="" loading="lazy" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
            {draft.image && (
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                {[['x', copy.frameX], ['y', copy.frameY]].map(([axis, label]) => (
                  <label key={axis} className="text-sm text-ink-2">
                    {label}
                    <input
                      type="range"
                      min="0"
                      max="100"
                      step="5"
                      className="mt-1 w-full"
                      value={Math.round(draft.crop[axis] * 100)}
                      onChange={(e) => patch({ crop: { ...draft.crop, [axis]: Number(e.target.value) / 100 } })}
                    />
                  </label>
                ))}
              </div>
            )}
          </fieldset>
          <p className="text-xs text-ink-2">{copy.hint}</p>
        </div>
      </div>
    </Dialog>
  )
}
