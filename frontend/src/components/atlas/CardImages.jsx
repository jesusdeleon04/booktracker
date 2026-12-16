import { useEffect, useState } from 'react'
import { prepareImage, studioApi } from '../../lib/studio'
import { thumbUrl } from '../../lib/shelf'

const MAX = 8

/**
 * The pictures of a card. They live in the author's library (the Studio's images), so one picture serves as many cards
 * as wanted: upload a new one or pick one that is already there. Removing it from a card does not delete the file.
 * `onSave(attrs)` keeps the list in the card's `attrs.adjuntos` (audios of a quick note stay as they are).
 */
export default function CardImages({ entity, onSave }) {
  const all = entity.attrs?.adjuntos || []
  const mine = all.filter((m) => m.type === 'imagen')
  const has = new Set(mine.map((m) => m.token))
  const [library, setLibrary] = useState(null) // null = closed
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => setLibrary(null), [entity.id])

  const keep = async (next) => {
    setError('')
    if (next.filter((m) => m.type === 'imagen').length > MAX) return setError(`Una ficha admite hasta ${MAX} imágenes.`)
    const attrs = { ...(entity.attrs || {}), adjuntos: next }
    if (!next.length) delete attrs.adjuntos
    setBusy(true)
    try {
      await onSave(attrs)
    } catch (e) {
      setError(e?.message || 'No se pudo guardar.')
    } finally {
      setBusy(false)
    }
  }
  const toggle = (token) => keep(has.has(token) ? all.filter((m) => m.token !== token) : [...all, { type: 'imagen', token }])

  const upload = async (files) => {
    setError('')
    setBusy(true)
    try {
      const added = []
      for (const file of files.slice(0, Math.max(0, MAX - mine.length))) {
        const ready = await prepareImage(file)
        added.push({ type: 'imagen', token: (await studioApi.uploadImage(ready.blob, { ...ready, name: 'atlas' })).token })
      }
      if (files.length > added.length) setError(`Una ficha admite hasta ${MAX} imágenes.`)
      if (added.length) await onSave({ ...(entity.attrs || {}), adjuntos: [...all, ...added] })
      setLibrary(null)
    } catch (e) {
      setError(e?.message || 'No se pudo subir la imagen.')
    } finally {
      setBusy(false)
    }
  }
  const openLibrary = async () => {
    if (library) return setLibrary(null)
    setError('')
    try {
      setLibrary((await studioApi.images()) || [])
    } catch (e) {
      setError(e?.message || 'No se pudo abrir tu biblioteca de imágenes.')
    }
  }

  return (
    <section className="atlas-images" aria-label="Imágenes de la ficha">
      <div className="atlas-sec">Imágenes</div>
      {mine.length > 0 && (
        <ul className="atlas-images-grid">
          {mine.map((m, i) => (
            <li key={m.token}>
              <a href={`/api/studio/media/${m.token}`} target="_blank" rel="noreferrer">
                <img src={thumbUrl(`/api/studio/media/${m.token}`, 320)} alt={`Imagen ${i + 1} de ${entity.name}`} loading="lazy" />
              </a>
              <button type="button" disabled={busy} aria-label={`Quitar la imagen ${i + 1} de la ficha`} onClick={() => toggle(m.token)}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="atlas-actions" style={{ marginTop: 0 }}>
        <label className="atlas-btn is-sm atlas-images-up">
          {busy ? 'Guardando…' : 'Subir imagen'}
          <input type="file" className="sr-only" accept="image/*" multiple disabled={busy} onChange={(e) => { upload([...e.target.files]); e.target.value = '' }} />
        </label>
        <button type="button" className="atlas-btn is-sm" aria-expanded={!!library} disabled={busy} onClick={openLibrary}>
          {library ? 'Cerrar biblioteca' : 'Elegir de tu biblioteca'}
        </button>
      </div>
      {library && (
        <div className="atlas-library">
          {library.length === 0 && <p className="atlas-hint">Aún no hay imágenes. Sube la primera y podrás usarla en cualquier ficha.</p>}
          <ul className="atlas-images-grid" aria-label="Tu biblioteca de imágenes">
            {library.filter((img) => img.token).map((img, i) => (
              <li key={img.id}>
                <button type="button" className="atlas-library-pick" aria-pressed={has.has(img.token)} disabled={busy}
                  aria-label={`${has.has(img.token) ? 'Quitar de la ficha' : 'Poner en la ficha'} la imagen ${i + 1}`} onClick={() => toggle(img.token)}>
                  <img src={thumbUrl(img.url, 320)} alt="" loading="lazy" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {error && <p className="atlas-hint" role="alert">{error}</p>}
    </section>
  )
}
