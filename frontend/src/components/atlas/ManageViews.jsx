import { QueryBuilder, WeightMap } from './Analysis'
import Continuity from './Continuity'
import Families from './Families'
import Lineage from './Lineage'
import Why from './Why'
import { CrossTable, History, Settings } from './Manage'

/** Bloque A · the Atlas views for managing the book's data: the cross table, the history and the book's own menus. */
export default function ManageViews({ vista, bookId, names, onOpen, cards = [] }) {
  const phone = typeof window !== 'undefined' && !!window.matchMedia?.('(max-width: 640px)').matches
  if (vista === 'linaje') return <Lineage bookId={bookId} cards={cards} phone={phone} onOpen={onOpen} />
  if (vista === 'porque') return <Why bookId={bookId} cards={cards} onOpen={onOpen} />
  if (vista === 'continuidad') return <Continuity bookId={bookId} cards={cards} />
  if (vista === 'familias') return <Families bookId={bookId} cards={cards} />
  if (vista === 'consultas') return <QueryBuilder bookId={bookId} cards={cards} />
  if (vista === 'peso') return <WeightMap bookId={bookId} cards={cards} onOpen={onOpen} phone={phone} />
  if (vista === 'tabla') return <CrossTable bookId={bookId} onOpen={onOpen} />
  if (vista === 'historial') return <History bookId={bookId} names={names} />
  return <Settings bookId={bookId} />
}
