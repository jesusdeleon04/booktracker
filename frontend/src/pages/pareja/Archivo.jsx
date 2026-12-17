import { useCallback, useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { Spinner } from '../../components/ui/Bits'
import PieceForm from '../../components/pareja/PieceForm'
import { Piece, PieceDialog } from '../../components/pareja/Pieces'
import PegarDialog from '../../components/pareja/album/PegarDialog'
import { parejaApi } from '../../lib/pareja/api'
import { T } from '../../lib/pareja/copy'
import Reliquias from '../../components/pareja/reliquias/Reliquias'
import { R } from '../../lib/pareja/reliquias'
import { useStore } from '../../store/useStore'

const FILTERS = ['all', 'photo', 'song', 'video', 'memory', 'quote', 'milestone']

/** El Archivo: what the two keep, laid out as collectible pieces on the sky. */
function Piezas({ data }) {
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
  return (
    <>
      {writable && <button className="btn btn-primary mt-4" onClick={() => setForm(true)}><Plus size={15} /> {T.archivo.add}</button>}
      <div className="no-scrollbar mt-6 flex gap-2 overflow-x-auto pb-1" role="group">
        {FILTERS.map((k) => (
          <button key={k} type="button" className="pareja-chip shrink-0" aria-pressed={kind === k} onClick={() => setKind(k)}>{k === 'all' ? T.archivo.all : T.piece.kinds[k]}</button>
        ))}
      </div>
      {items === null && <div className="grid min-h-40 place-items-center"><Spinner /></div>}
      {items?.length === 0 && <p className="pareja-glass mt-8 p-8 text-center text-ink-2">{T.archivo.empty}</p>}
      <div className="pareja-board mt-6">
        {items?.map((o) => <Piece key={o.id} obj={o} onOpen={setPiece} />)}
      </div>
      <PieceForm open={form} onClose={() => setForm(false)} onSaved={load} firstKind={kind === 'all' ? 'photo' : kind} />
      <PieceDialog obj={piece} onClose={() => setPiece(null)} onWithdraw={withdraw} readOnly={!writable} onPaste={(o) => { setPaste({ refKind: 'object', refId: o.id }); setPiece(null) }} />
      <PegarDialog target={paste} onClose={() => setPaste(null)} />
    </>
  )
}

export default function Archivo({ data }) {
  const [tab, setTab] = useState('piezas')
  return (
    <div className="pareja-wrap">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="pareja-title text-5xl md:text-6xl">{T.archivo.title}</h1>
        <div className="flex gap-2" role="group">
          {[['piezas', R.pieces], ['reliquias', R.tab]].map(([key, label]) => <button key={key} type="button" className="pareja-chip min-h-11" aria-pressed={tab === key} onClick={() => setTab(key)}>{label}</button>)}
        </div>
      </header>
      {tab === 'piezas' ? <Piezas data={data} /> : <Reliquias data={data} />}
    </div>
  )
}
