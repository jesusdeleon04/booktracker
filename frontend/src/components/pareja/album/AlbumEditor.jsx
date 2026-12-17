import { useRef } from 'react'
import { ArrowUpToLine, Lock, Maximize2, Minimize2, RotateCcw, RotateCw, Trash2 } from 'lucide-react'
import InlinePiece from './InlinePiece'
import { BLANK, fromObject, usePieceSaver } from './usePieceSaver'
import { parejaApi } from '../../../lib/pareja/api'
import { A, FIXES } from '../../../lib/pareja/album'

export function Tool({ label, icon: Icon, ...rest }) {
  return <button type="button" className="album-tool" aria-label={label} title={label} {...rest}><Icon size={17} /></button>
}

/**
 * The piece open on its sheet. `draft` = 'piece' | 'note' for a new one; otherwise `item` is a pasted piece:
 * your own Archivo piece is edited whole, anything else only takes your caption and note.
 */
export default function AlbumEditor({ pageId, draft, item, onEdit, onRemove, onDone }) {
  const own = item?.refKind === 'object' && item.mine && item.source
  const fields = draft || (own ? 'piece' : item.refKind === 'note' ? 'note' : 'layout')
  const { save } = usePieceSaver(item?.refId || null)
  const pasted = useRef(item?.id || null)
  const value = draft === 'piece' ? BLANK : fields === 'piece' ? fromObject({ ...item.source, kind: item.source.type, happenedOn: item.source.date }) : { note: item?.note || '', caption: item?.caption || '' }

  const onSave = async (v) => {
    if (fields === 'piece') {
      const made = await save(v)
      if (!pasted.current) pasted.current = (await parejaApi.paste({ refKind: 'object', refId: made.id, pageId })).id
    } else if (pasted.current) {
      await parejaApi.editItem(pasted.current, fields === 'note' ? { note: v.note } : { note: v.note, caption: v.caption })
    } else {
      pasted.current = (await parejaApi.paste({ refKind: 'note', note: v.note, pageId })).id
    }
  }

  return (
    <InlinePiece
      value={value} fields={fields} isNew={Boolean(draft)} onSave={onSave} onDone={onDone} className="on-sheet"
      bar={item ? ({ flush }) => {
        const act = async (fn) => { await flush(); await fn() }
        return (
          <>
            <Tool label={A.left} icon={RotateCcw} onClick={() => act(() => onEdit(item.id, { rot: item.rot - 4 }))} />
            <Tool label={A.right} icon={RotateCw} onClick={() => act(() => onEdit(item.id, { rot: item.rot + 4 }))} />
            <Tool label={A.smaller} icon={Minimize2} onClick={() => act(() => onEdit(item.id, { size: item.size - 6 }))} />
            <Tool label={A.bigger} icon={Maximize2} onClick={() => act(() => onEdit(item.id, { size: item.size + 6 }))} />
            <Tool label={A.front} icon={ArrowUpToLine} onClick={() => act(() => onEdit(item.id, { front: true }))} />
            <select className="pareja-field album-fix" aria-label={A.fix} value={item.fixStyle} onChange={(e) => act(() => onEdit(item.id, { fixStyle: e.target.value }))}>
              {FIXES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <Tool label={A.lock} icon={Lock} onClick={async () => { await flush(); await onEdit(item.id, { locked: true }); onDone() }} />
            <Tool label={A.remove} icon={Trash2} onClick={async () => { await onRemove(item.id); onDone() }} />
          </>
        )
      } : undefined}
    />
  )
}
