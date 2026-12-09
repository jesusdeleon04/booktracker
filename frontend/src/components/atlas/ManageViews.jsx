import { CrossTable, History, Settings } from './Manage'

/** Bloque A · the Atlas views for managing the book's data: the cross table, the history and the book's own menus. */
export default function ManageViews({ vista, bookId, names, onOpen }) {
  if (vista === 'tabla') return <CrossTable bookId={bookId} onOpen={onOpen} />
  if (vista === 'historial') return <History bookId={bookId} names={names} />
  return <Settings bookId={bookId} />
}
