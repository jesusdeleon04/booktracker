import { useRef } from 'react'
import { parejaApi } from '../../../lib/pareja/api'
import { shrink } from '../PieceForm'

export const BLANK = { kind: 'memory', title: '', body: '', source: '', url: '', happenedOn: '' }

export const fromObject = (o) => ({
  kind: o.kind, title: o.title || '', body: o.body || '', source: o.source || '', url: o.url || '', happenedOn: o.happenedOn || '', hasPhoto: Boolean(o.photoUrl), hasMusic: Boolean(o.music),
})

/** Creates the piece the first time and updates it afterwards. `id` is null for a new one. */
export function usePieceSaver(id) {
  const ref = useRef(id)
  const save = async (v) => {
    const fields = { kind: v.kind, title: v.title, body: v.body, source: v.source, url: v.url, happenedOn: v.happenedOn || null }
    if (ref.current) return parejaApi.editObject(ref.current, { ...fields, musicId: v.song?.id })
    let mediaId
    if (v.kind === 'photo' && v.file) {
      const { blob, width, height } = await shrink(v.file)
      mediaId = (await parejaApi.uploadPhoto(blob, { width, height })).id
    }
    const made = await parejaApi.createObject({ ...fields, mediaId, musicId: v.song?.id })
    ref.current = made.id
    return made
  }
  return { ref, save }
}
