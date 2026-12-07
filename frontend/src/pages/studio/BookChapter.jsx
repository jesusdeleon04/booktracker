import { useRef } from 'react'
import { useParams } from 'react-router'
import StudioEditor from './Editor'

/** /estudio/libro/:bookId/escrito/:id — a chapter written inside its book. The same typewriter, mounted
 *  once per chapter: moving to another chapter unmounts this one, which keeps its local copy and sends
 *  what is pending (the editor's own leaving path), so nothing is lost between chapters.
 *  A new chapter keeps its editor when it gets its id (`nuevo` → 12): the person is still typing. */
export default function BookChapter() {
  const { id } = useParams()
  const last = useRef({ id, key: id })
  if (last.current.id !== id) {
    const fromNew = last.current.id === 'nuevo' && id !== 'nuevo'
    last.current = { id, key: fromNew ? last.current.key : id }
  }
  return <StudioEditor key={last.current.key} />
}
