// What the house shows about people: how long they have been in, and who sits in the empty chair.

const DAY = 86400000

/** A soft rank, by time only: nobody competes for it. */
export function tenure(joinedAt, now = Date.now()) {
  const days = (now - new Date(joinedAt).getTime()) / DAY
  if (days < 30) return 'Recién llegado'
  if (days < 180) return 'De la casa'
  if (days < 730) return 'Veterano de la mesa'
  return 'Memoria de la casa'
}

/** Poets already in Lectio's own selection (backend/services/poetry/curated.py). One per month, the same for everybody. */
export const CHAIR_POETS = [
  'Sor Juana Inés de la Cruz', 'Gustavo Adolfo Bécquer', 'Rosalía de Castro', 'Rubén Darío', 'Antonio Machado', 'Delmira Agustini',
  'José Asunción Silva', 'Alfonsina Storni', 'César Vallejo', 'Federico García Lorca', 'Walt Whitman', 'Emily Dickinson',
]

export const chairPoet = (date = new Date()) => CHAIR_POETS[(date.getFullYear() * 12 + date.getMonth()) % CHAIR_POETS.length]
