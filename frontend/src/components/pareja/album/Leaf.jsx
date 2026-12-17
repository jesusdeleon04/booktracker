import { useState } from 'react'

/** The sheet of paper that turns over when the page changes. `turn` grows on every change; `dir` says which way. */
export default function Leaf({ turn, dir }) {
  const [done, setDone] = useState(0)
  if (!turn || done === turn) return null
  return (
    <span key={turn} className={`hoja-que-pasa ${dir > 0 ? 'adelante' : 'atras'}`} aria-hidden="true" onAnimationEnd={() => setDone(turn)}>
      <i /><i />
    </span>
  )
}
