import { useState } from 'react'
import { Palette, Plus, Trash2 } from 'lucide-react'
import BookLook from './BookLook'
import { look as lookCopy } from '../../lib/copy'
import { Dialog } from '../ui/Dialog'
import { useStudio } from '../../store/useStudio'
import { useStore } from '../../store/useStore'
import { CATEGORY_COLORS, studioApi } from '../../lib/studio'

function ColorDots({ value, onChange }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {CATEGORY_COLORS.map((c) => (
        <button
          key={c}
          type="button"
          onClick={() => onChange(c)}
          className="h-5 w-5 rounded-full transition hover:scale-110"
          style={{ background: c, boxShadow: value === c ? '0 0 0 2px var(--surface), 0 0 0 3.5px var(--text)' : 'none' }}
          aria-label={`Color ${c}`}
        />
      ))}
    </div>
  )
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

function Row({ cat, categories, onLook }) {
  const updateCategory = useStudio((s) => s.updateCategory)
  const deleteCategory = useStudio((s) => s.deleteCategory)
  const toast = useStore((s) => s.toast)
  const [name, setName] = useState(cat.name)
  const [colors, setColors] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [impact, setImpact] = useState(null)
  const [retire, setRetire] = useState(false)
  const [busy, setBusy] = useState(false)
  const others = categories.filter((c) => c.id !== cat.id)
  const [moveTo, setMoveTo] = useState('')

  const saveName = async () => {
    const n = name.trim()
    if (!n || n === cat.name) return setName(cat.name)
    const ok = await updateCategory(cat.id, { name: n })
    if (!ok) setName(cat.name)
  }

  // What deleting would touch is asked of the server when the person opens the confirmation.
  const askDelete = async () => {
    if (deleting) return setDeleting(false)
    setDeleting(true)
    setImpact(null)
    setRetire(false)
    try {
      setImpact(await studioApi.bookImpact(cat.id))
    } catch (err) {
      toast(err.message, { tone: 'error' })
      setDeleting(false)
    }
  }

  const remove = async () => {
    setBusy(true)
    const res = await deleteCategory(cat.id, { moveTo: moveTo ? Number(moveTo) : undefined, retire })
    setBusy(false)
    if (!res) return
    const target = categories.find((c) => c.id === res.movedTo)
    const where = target ? `pasaron a «${target.name}»` : 'quedaron como sueltos'
    toast(res.moved ? `Libro eliminado. ${plural(res.moved, 'escrito', 'escritos')} ${where}.` : 'Libro eliminado.', { tone: 'success' })
  }

  return (
    <li className="rounded-2xl border border-line px-3 py-2.5">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => setColors(!colors)}
          className="h-6 w-6 shrink-0 rounded-full ring-1 ring-line-strong transition hover:scale-110"
          style={{ background: cat.color }}
          aria-label="Cambiar color"
        />
        <input
          className="min-w-0 flex-1 bg-transparent py-1 font-medium outline-none focus:border-b focus:border-accent"
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          onBlur={saveName}
          onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          aria-label="Nombre del libro"
        />
        <span className="font-mono text-xs text-ink-3">{cat.count || 0}</span>
        <button type="button" className="btn btn-ghost btn-icon btn-sm text-ink-3" onClick={() => onLook(cat.id)} aria-label={`${lookCopy.open} ${cat.name}`} title={lookCopy.open}>
          <Palette size={14} />
        </button>
        <button type="button" className="btn btn-ghost btn-icon btn-sm text-ink-3" onClick={askDelete} aria-label={`Eliminar ${cat.name}`} aria-expanded={deleting} title="Eliminar libro">
          <Trash2 size={14} />
        </button>
      </div>
      {colors && (
        <div className="mt-2.5 pl-9">
          <ColorDots
            value={cat.color}
            onChange={(c) => {
              updateCategory(cat.id, { color: c })
              setColors(false)
            }}
          />
        </div>
      )}
      {deleting && (
        <div className="mt-3 rounded-xl bg-surface-2 p-3 text-sm" role="group" aria-label={`Eliminar «${cat.name}»`}>
          {!impact ? (
            <p className="text-ink-3">Mirando qué toca…</p>
          ) : (
            <>
              <p className="font-medium">¿Eliminar «{cat.name}»?</p>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-2">
                {impact.writings > 0 ? (
                  <li>
                    Sus {plural(impact.writings, 'escrito', 'escritos')} <strong>no se borran</strong>: pasan a «Sueltos» o al libro que elijas.
                  </li>
                ) : (
                  <li>No tiene escritos propios.</li>
                )}
                {impact.guests > 0 && <li>{plural(impact.guests, 'escrito invitado', 'escritos invitados')} dejan de aparecer aquí; siguen en su libro.</li>}
                {(impact.hasSheet || impact.items > 0) && <li>Se borran su ficha (portada, dedicatoria, edición) y el orden de sus capítulos.</li>}
                {impact.publication ? (
                  <li>
                    Está publicado en la Tertulia: {impact.publication.withdrawn ? 'ya está retirado de la vista de tus amigos, y' : 'tus amigos seguirán viendo la copia ya publicada,'} pero no podrás actualizarlo.
                  </li>
                ) : null}
                {impact.writings > 0 && <li>Los libros que ya enviaste a tus amigos se quedan en su buzón.</li>}
              </ul>
              {impact.writings > 0 && others.length > 0 && (
                <label className="mt-3 flex flex-wrap items-center gap-2">
                  <span>Llevar sus escritos a</span>
                  <select className="field h-9 w-auto py-1" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}>
                    <option value="">Sueltos</option>
                    {others.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              {impact.publication && !impact.publication.withdrawn && (
                <label className="mt-3 flex items-start gap-2">
                  <input type="checkbox" className="mt-1" checked={retire} onChange={(e) => setRetire(e.target.checked)} />
                  <span>Retirar también la publicación de la Tertulia</span>
                </label>
              )}
              <div className="mt-3 flex items-center justify-end gap-2">
                <button className="btn btn-sm" onClick={() => setDeleting(false)}>
                  Cancelar
                </button>
                <button className="btn btn-sm border-transparent bg-[var(--ember)] text-white hover:bg-[var(--ember)]" onClick={remove} disabled={busy}>
                  Eliminar libro
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </li>
  )
}

/** Create, rename, recolour and delete the books of the studio. */
export default function BookManager({ open, onClose }) {
  const categories = useStudio((s) => s.categories)
  const createCategory = useStudio((s) => s.createCategory)
  const [name, setName] = useState('')
  const [color, setColor] = useState(CATEGORY_COLORS[3])
  const [lookFor, setLookFor] = useState(null)

  const add = async (e) => {
    e.preventDefault()
    if (!name.trim()) return
    const cat = await createCategory(name.trim(), color)
    if (cat) setName('')
  }

  return (
    <>
    <Dialog open={open && lookFor === null} onClose={onClose} title="Mis libros" width="max-w-lg">
      <p className="mb-4 text-sm text-ink-2">Un libro reúne tus escritos: cada escrito es un capítulo. Si borras un libro, sus escritos no se pierden: pasan a «Sueltos» o al libro que elijas.</p>
      <ul className="space-y-2">
        {categories.map((c) => (
          <Row key={c.id} cat={c} categories={categories} onLook={setLookFor} />
        ))}
      </ul>
      <form onSubmit={add} className="mt-5 rounded-2xl border border-dashed border-line-strong p-3">
        <p className="kicker mb-2">Nuevo libro</p>
        <div className="flex gap-2">
          <input className="field" placeholder="Microrrelatos, Canciones, Viajes…" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} />
          <button className="btn btn-primary shrink-0" disabled={!name.trim()}>
            <Plus size={15} /> Crear
          </button>
        </div>
        <div className="mt-3">
          <ColorDots value={color} onChange={setColor} />
        </div>
      </form>
    </Dialog>
    <BookLook open={lookFor !== null} onClose={() => setLookFor(null)} bookId={lookFor} />
    </>
  )
}
