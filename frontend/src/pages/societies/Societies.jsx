import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Route, Routes, useLocation, useParams } from 'react-router'
import { Spinner } from '../../components/ui/Bits'
import { societiesApi } from '../../lib/societies/api'
import { Crest, SocietyContext, TopBar } from './shared'
import Lista from './Lista'
import Fundar from './Fundar'
import Invitacion from './Invitacion'
import Cueva from './Cueva'
import './societies.css'
import './rooms.css'

const Corrillo = lazy(() => import('./Corrillo'))
const Lecturas = lazy(() => import('./Lecturas'))
const Escribir = lazy(() => import('./Escribir'))
const Temas = lazy(() => import('./Temas'))
const Votacion = lazy(() => import('./Votacion'))
const Juramento = lazy(() => import('./Juramento'))
const Miembros = lazy(() => import('./Miembros'))
const Himno = lazy(() => import('./Himno'))
const Cartas = lazy(() => import('./Cartas'))
const Biblioteca = lazy(() => import('./Biblioteca'))
const Antologia = lazy(() => import('./Antologia'))
const Desafios = lazy(() => import('./Desafios'))
const Ajustes = lazy(() => import('./Ajustes'))

function Waiting({ error }) {
  return (
    <div style={{ minHeight: '60dvh', display: 'grid', placeItems: 'center', padding: 24, textAlign: 'center' }}>
      {error ? <p className="soc-error">{error}</p> : <Spinner />}
    </div>
  )
}

/** A society: loads it once and shares it with its screens. The cave is the front door. */
function SocietyRoutes() {
  const { id } = useParams()
  const { pathname } = useLocation()
  const [society, setSociety] = useState(null)
  const [error, setError] = useState(null)
  const current = useRef(id)
  current.current = id

  const reload = useCallback(async () => {
    try {
      const s = await societiesApi.get(id)
      if (current.current === id) {
        setSociety(s)
        setError(null)
      }
      return s
    } catch (err) {
      if (current.current === id) setError(err.status === 404 ? 'Esta sociedad no existe o no estás en ella.' : err.message)
      return null
    }
  }, [id])

  useEffect(() => {
    setSociety(null)
    reload()
  }, [reload])

  if (error && !society) return <Waiting error={error} />
  if (!society) return <Waiting />
  const base = `/tertulia/sociedades/${id}`
  const atCave = pathname.replace(/\/$/, '') === base
  return (
    <SocietyContext.Provider value={{ society, reload, setSociety, base }}>
      {atCave ? (
        <TopBar to="/tertulia/sociedades" label="Mis sociedades">
          <Crest society={society} />
          <span className="soc-top-name">{society.name}</span>
        </TopBar>
      ) : (
        <TopBar to={base} label="La cueva">
          <Crest society={society} />
          <span className="soc-top-name">{society.name}</span>
        </TopBar>
      )}
      <Suspense fallback={<Waiting />}>
        <Routes>
          <Route index element={<Cueva />} />
          <Route path="corrillo" element={<Corrillo />} />
          <Route path="lecturas" element={<Lecturas />} />
          <Route path="escribir" element={<Escribir />} />
          <Route path="temas" element={<Temas />} />
          <Route path="himno" element={<Himno />} />
          <Route path="cartas" element={<Cartas />} />
          <Route path="biblioteca" element={<Biblioteca />} />
          <Route path="antologia" element={<Antologia />} />
          <Route path="desafios" element={<Desafios />} />
          <Route path="escudo" element={<Votacion />} />
          <Route path="juramento" element={<Juramento />} />
          <Route path="miembros" element={<Miembros />} />
          <Route path="actas" element={<Antologia initial="actas" />} />
          <Route path="ajustes" element={<Ajustes />} />
          <Route path="*" element={<Cueva />} />
        </Routes>
      </Suspense>
    </SocietyContext.Provider>
  )
}

/** /tertulia/sociedades/*: my societies, founding, accepting an invitation, and inside each society its screens. */
export default function Societies() {
  return (
    <div className="soc-root">
      <Routes>
        <Route index element={<Lista />} />
        <Route path="fundar" element={<Fundar />} />
        <Route path="invitacion/:code" element={<Invitacion />} />
        <Route path=":id/*" element={<SocietyRoutes />} />
      </Routes>
    </div>
  )
}
