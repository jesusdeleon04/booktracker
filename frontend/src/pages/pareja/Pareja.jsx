import { Suspense, lazy, useEffect, useState } from 'react'
import { Route, Routes } from 'react-router'
import { Spinner } from '../../components/ui/Bits'
import { ParejaFrame } from '../../components/pareja/ParejaShell'
import ParejaShell from '../../components/pareja/ParejaShell'
import { T } from '../../lib/pareja/copy'
import { usePareja } from '../../store/usePareja'
import Entrada from './Entrada'
import Despedida from './Despedida'
import Umbral from './Umbral'

const Libro = lazy(() => import('./NuestroLibro'))
const Carta = lazy(() => import('./CartaAbierta'))
const LeerCarta = lazy(() => import('./LeerCarta'))
const Laboratorio = lazy(() => import('./Laboratorio'))
const Archivo = lazy(() => import('./Archivo'))

function Waiting({ error }) {
  return (
    <ParejaFrame>
      <div className="grid min-h-dvh place-items-center px-6 text-center text-ink-2">
        {error ? <p>{error}</p> : <span className="flex items-center gap-2"><Spinner /> {T.loading}</span>}
      </div>
    </ParejaFrame>
  )
}

/** /tertulia/pareja/*: the doorway decides what to show; inside, the five spaces. */
export default function Pareja() {
  const { data, loading, error, load } = usePareja()
  const [starting, setStarting] = useState(false) // a closed book's owner asked to begin another universe
  const [peek, setPeek] = useState(false) // reading the closed book once more
  useEffect(() => {
    load()
  }, [load])

  if (loading && !data) return <Waiting />
  if (!data) return <Waiting error={error} />
  const status = data.status
  if (status === 'none' || status === 'pending_out' || status === 'pending_in' || (status === 'closed' && starting)) {
    return (
      <ParejaFrame>
        <Umbral data={status === 'closed' ? { status: 'none' } : data} onAgain={status === 'closed' ? () => setStarting(false) : null} />
      </ParejaFrame>
    )
  }
  if (status === 'closed' && !peek) {
    return (
      <ParejaFrame>
        <Despedida data={data} onRead={() => setPeek(true)} onAgain={() => setStarting(true)} />
      </ParejaFrame>
    )
  }
  return (
    <ParejaShell data={data}>
      <Suspense fallback={<div className="grid min-h-[50dvh] place-items-center"><Spinner /></div>}>
        <Routes>
          <Route index element={<Entrada data={data} onAgain={() => setStarting(true)} />} />
          <Route path="libro" element={<Libro data={data} />} />
          <Route path="carta" element={<Carta data={data} />} />
          <Route path="carta/nueva" element={<Carta data={data} composing />} />
          <Route path="carta/borrador/:id" element={<Carta data={data} composing />} />
          <Route path="carta/:id" element={<LeerCarta data={data} />} />
          <Route path="laboratorio" element={<Laboratorio data={data} />} />
          <Route path="archivo" element={<Archivo data={data} />} />
          <Route path="*" element={<Entrada data={data} onAgain={() => setStarting(true)} />} />
        </Routes>
      </Suspense>
    </ParejaShell>
  )
}
