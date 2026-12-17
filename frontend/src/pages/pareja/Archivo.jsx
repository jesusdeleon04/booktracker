import { useCallback, useEffect, useState } from 'react'
import { BookPlus, Plus } from 'lucide-react'
import Mueble from '../../components/pareja/Mueble'
import PieceForm from '../../components/pareja/PieceForm'
import { PieceDialog, usePhoto } from '../../components/pareja/Pieces'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import Reliquias from '../../components/pareja/reliquias/Reliquias'
import { R } from '../../lib/pareja/reliquias'
import { A } from '../../lib/pareja/album'
import { KINDS } from '../../lib/pareja/kinds'
import { useStore } from '../../store/useStore'

const FILTERS = ['all', 'photo', 'song', 'video', 'memory', 'quote', 'milestone']

const CHEST = { src: '/eros/cofre.webp', width: 734, height: 500 }
const SLOTS = [[6, 10, -2], [24, 9, 2], [42, 9, -1], [60, 8, 2], [8, 29, 2], [26, 28, -2], [44, 28, 1], [62, 27, -2]]
/** The compartments of the chest, as [left, top, width, height] in % of the picture: touching one keeps only that kind. */
const HOLES = { photo: [7, 48, 25, 30], song: [29, 45, 18, 15], video: [33, 59, 21, 17], memory: [46, 41, 19, 15], quote: [55, 56, 21, 14], milestone: [63, 37, 23, 14] }

function Card({ obj, onOpen }) {
  const src = usePhoto(obj.photoUrl)
  const Icon = KINDS[obj.kind].icon
  const text = obj.title || obj.body || T.piece.kinds[obj.kind]
  return (
    <button type="button" className="ficha" onClick={() => onOpen(obj)} aria-label={`${T.piece.kinds[obj.kind]}: ${text}`}>
      {(src || obj.artworkUrl) && <img src={src || obj.artworkUrl} alt="" referrerPolicy="no-referrer" />}
      <b>{text}</b>
      <small><Icon size={11} className="inline" /> {obj.authorName}</small>
    </button>
  )
}

/** El Archivo: what the two keep, inside the chest. */
function Piezas({ data, tabs }) {
  const toast = useStore((s) => s.toast)
  const [kind, setKind] = useState('all')
  const [items, setItems] = useState(null)
  const [form, setForm] = useState(false)
  const [piece, setPiece] = useState(null)
  const [paste, setPaste] = useState(null)
  const writable = data.status === 'active' && !data.locked
  const load = useCallback(() => parejaApi.objects(kind === 'all' ? undefined : kind).then(setItems).catch(() => setItems([])), [kind])
  useEffect(() => {
    setItems(null)
    load()
  }, [load])
  const withdraw = async (obj) => {
    try {
      await parejaApi.withdrawObject(obj.id)
      setPiece(null)
      load()
    } catch (err) {
      toast(err.message, { tone: 'error' })
    }
  }
  const card = (o) => (
    <>
      <Card obj={o} onOpen={setPiece} />
      {writable && <button type="button" className="escritorio-pegar" aria-label={`${A.paste}: ${o.title || T.piece.kinds[o.kind]}`} title={A.paste} onClick={() => setPaste({ refKind: 'object', refId: o.id })}><BookPlus size={17} /></button>}
    </>
  )
  return (
    <>
      <Mueble
        name="archivo" title={T.archivo.title} picture={CHEST} slots={SLOTS} items={items} render={card} empty={T.archivo.empty}
        action={writable && <button type="button" className="escritorio-placa escritorio-escribir" onClick={() => setForm(true)}><Plus size={15} /> {T.archivo.add}</button>}
        filters={(
          <>
            {FILTERS.map((k) => <button key={k} type="button" className="escritorio-placa" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? T.archivo.all : T.piece.kinds[k]}</button>)}
            {tabs}
          </>
        )}
      >
        {Object.entries(HOLES).map(([k, [left, top, width, height]]) => (
          <button key={k} type="button" className="compartimento" aria-pressed={kind === k} aria-label={`Compartimento: ${T.piece.kinds[k]}`} onClick={() => setKind(kind === k ? 'all' : k)} style={{ left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` }} />
        ))}
      </Mueble>
      <PieceForm open={form} onClose={() => setForm(false)} onSaved={load} firstKind={kind === 'all' ? 'photo' : kind} />
      <PieceDialog obj={piece} onClose={() => setPiece(null)} onWithdraw={withdraw} readOnly={!writable} onPaste={(o) => { setPaste({ refKind: 'object', refId: o.id }); setPiece(null) }} />
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
    </>
  )
}

export default function Archivo({ data }) {
  const [tab, setTab] = useState('piezas')
  const tabs = [['piezas', R.pieces], ['reliquias', R.tab]].map(([key, label]) => <button key={key} type="button" className="escritorio-placa" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)
  if (tab === 'piezas') return <Piezas data={data} tabs={tabs} />
  return (
    <div className="pareja-wrap">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="pareja-title text-5xl md:text-6xl">{T.archivo.title}</h1>
        <div className="flex gap-2" role="group">{tabs}</div>
      </header>
      <Reliquias data={data} />
    </div>
  )
}
