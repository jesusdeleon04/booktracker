import { useEffect, useRef, useState } from 'react'
import { ImagePlus, Images, Upload } from 'lucide-react'
import { Dialog } from '../ui/Dialog'
import { Segmented, Spinner } from '../ui/Bits'
import { prepareImage, studioApi } from '../../lib/studio'
import { cleanLabel } from '../../lib/studioBlocks'
import { useStudio } from '../../store/useStudio'
import { useStore } from '../../store/useStore'
import { studioMedia as copy } from '../../lib/copy'

/**
 * Put a picture on the page: upload one (on a phone this opens the photo library) or reuse one from
 * the studio's image library, with an optional caption. `onInsert({token, url}, caption)`.
 */
export default function InsertImageDialog({ open, onClose, onInsert }) {
  const images = useStudio((s) => s.images)
  const loadImages = useStudio((s) => s.loadImages)
  const addImage = useStudio((s) => s.addImage)
  const toast = useStore((s) => s.toast)
  const [tab, setTab] = useState('upload')
  const [caption, setCaption] = useState('')
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState(false)
  const inputRef = useRef(null)

  useEffect(() => {
    if (!open) return
    setCaption('')
    if (images === null) loadImages()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  useEffect(() => {
    if (open && images && images.length) setTab((t) => (t === 'upload' && images.length ? 'library' : t))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, images === null])

  const place = (img) => {
    if (!img?.token) {
      toast(copy.imageNoToken, { tone: 'error' })
      return
    }
    onInsert(img, cleanLabel(caption))
    onClose()
  }

  const upload = async (file) => {
    if (!file) return
    setBusy(true)
    try {
      const prepared = await prepareImage(file)
      const img = await studioApi.uploadImage(prepared.blob, { ...prepared, name: 'imagen' })
      addImage(img)
      place(img)
    } catch (err) {
      toast(err.message, { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onClose={onClose} title={copy.imageTitle} width="max-w-2xl">
      <label className="block">
        <span className="kicker mb-1.5 block">{copy.captionLabel}</span>
        <input className="field" value={caption} maxLength={160} onChange={(e) => setCaption(e.target.value)} placeholder={copy.captionPlaceholder} enterKeyHint="done" />
      </label>

      <div className="mt-5">
        <Segmented
          layoutId="insert-image-tabs"
          value={tab}
          onChange={setTab}
          options={[
            { value: 'upload', label: copy.upload, icon: <Upload size={14} /> },
            { value: 'library', label: copy.library, icon: <Images size={14} /> },
          ]}
        />
      </div>

      {tab === 'upload' && (
        <label
          onDragOver={(e) => {
            e.preventDefault()
            setDrag(true)
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDrag(false)
            upload(e.dataTransfer.files?.[0])
          }}
          className={`mt-5 flex min-h-44 cursor-pointer flex-col items-center justify-center gap-3 rounded-[22px] border-2 border-dashed p-6 text-center transition ${drag ? 'border-accent bg-accent-soft' : 'border-line-strong hover:border-ink-3'}`}
        >
          {busy ? <Spinner size={26} className="text-accent" /> : <ImagePlus size={30} className="text-ink-3" />}
          <span className="font-display text-xl">{busy ? copy.preparing : copy.dropImage}</span>
          <span className="max-w-sm text-sm text-ink-3">{copy.imageHint}</span>
          <input ref={inputRef} type="file" accept="image/*" hidden onChange={(e) => upload(e.target.files?.[0])} disabled={busy} />
        </label>
      )}

      {tab === 'library' && (
        <div className="mt-5">
          {images === null ? (
            <div className="grid grid-cols-3 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="shimmer aspect-[3/4] rounded" />
              ))}
            </div>
          ) : images.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-line-strong p-8 text-center text-sm text-ink-2">{copy.noImages}</p>
          ) : (
            <div className="grid max-h-[46vh] grid-cols-3 gap-3 overflow-y-auto p-1 sm:grid-cols-4">
              {images.map((img) => (
                <button key={img.id} onClick={() => place(img)} className="relative block aspect-[3/4] w-full overflow-hidden rounded-[4px] opacity-90 transition hover:opacity-100" aria-label={copy.useImage}>
                  <img src={img.url} alt="" loading="lazy" className="h-full w-full object-cover" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </Dialog>
  )
}
