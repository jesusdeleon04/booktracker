import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router'
import './rail.css'

/**
 * The folders of the Atlas. Every view hangs from one of them; a folder with a single leaf is itself the link.
 * A leaf is [view, label, category?]: the card folders are the «fichas» view filtered by category.
 */
export const FOLDERS = [
  { key: 'portada', title: 'Portada', icon: 'portada', items: [['', 'Portada']] },
  { key: 'fichas', title: 'Todas las fichas', icon: 'fichas', items: [['fichas', 'Todas las fichas']] },
  { key: 'personajes', title: 'Personajes', icon: 'personajes', items: [['fichas', 'Fichas', 'personajes'], ['linaje', 'Linaje']] },
  { key: 'relaciones', title: 'Relaciones', icon: 'relaciones', items: [['resonancias', 'Arcos de capítulos'], ['constelacion', 'Red de vínculos'], ['familias', 'Familias semánticas']] },
  { key: 'cronologia', title: 'Cronología', icon: 'cronologia', items: [['cronologia', 'Línea de tiempo'], ['fichas', 'Hitos', 'cronologia'], ['porque', '¿Por qué?']] },
  { key: 'lugares', title: 'Lugares', icon: 'lugares', items: [['fichas', 'Lugares', 'lugares']] },
  { key: 'temas', title: 'Temas', icon: 'temas', items: [['fichas', 'Temas', 'temas']] },
  { key: 'simbolos', title: 'Símbolos', icon: 'simbolos', items: [['fichas', 'Símbolos', 'simbolos']] },
  { key: 'notas', title: 'Notas', icon: 'notas', items: [['fichas', 'Notas', 'notas']] },
  { key: 'lecturas', title: 'Lecturas', icon: 'lecturas', items: [['huella', 'Huella'], ['tabla', 'Tabla'], ['peso', 'Peso'], ['consultas', 'Consultas'], ['continuidad', 'Continuidad']] },
  { key: 'revision', title: 'Revisión', icon: 'revision', items: [['hallazgos', 'Hallazgos'], ['huerfanos', 'Huérfanos'], ['historial', 'Historial'], ['ajustes', 'Menús']] },
]

const ICONS = {
  portada: 'M6 3h12v18H6zM9 3v18M12 8h4',
  fichas: 'M4 7h13v13H4zM7 4h13v13',
  personajes: 'M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8M4 21c0-4.5 3.6-7 8-7s8 2.5 8 7',
  relaciones: 'M6 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6M18 4a3 3 0 1 0 0 6a3 3 0 1 0 0-6M12 16a3 3 0 1 0 0 6a3 3 0 1 0 0-6M9 7h6M8 10l3 6M16 10l-3 6',
  cronologia: 'M12 5a8 8 0 1 0 0 16a8 8 0 1 0 0-16M12 9v4l3 2M10 2h4',
  lugares: 'M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',
  temas: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1c3-2 6-2 9-1V5c-3-1-6-1-9 1zM12 6v14',
  simbolos: 'M12 3l9 16H3zM12 3v16',
  notas: 'M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h5',
  lecturas: 'M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14M16 16l5 5',
  revision: 'M12 3l9 9l-9 9l-9-9zM12 8v5M12 16v.5',
}

function Icon({ name }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={ICONS[name]} />
    </svg>
  )
}

/** Which leaf is open: a «fichas» leaf also needs its category to match. */
const isHere = ([view, , cat], vista, category) => view === vista && (view !== 'fichas' || (cat || '') === (category || ''))

export default function Rail({ base, vista, category, findings = 0 }) {
  const location = useLocation()
  const folder = FOLDERS.find((f) => f.items.some((i) => isHere(i, vista, category))) || FOLDERS[0]
  const active = folder.key
  const [opened, setOpened] = useState({}) // key → true | false, only what the reader has toggled
  const [menu, setMenu] = useState(false) // narrow screens: the whole index folds behind one button
  useEffect(() => {
    setMenu(false)
    setOpened((o) => (o[active] === false ? { ...o, [active]: true } : o))
  }, [location.pathname, location.search, active])
  const href = ([view, , cat]) => `${base}${view ? `/${view}` : ''}${cat ? `?cat=${cat}` : ''}`
  const leaf = folder.items.find((i) => isHere(i, vista, category))
  const badge = findings ? <span className="atlas-rail-badge"> · {findings}</span> : null

  return (
    <nav className={`atlas-rail${menu ? ' is-open' : ''}`} aria-label="Secciones del Atlas">
      <button type="button" className="atlas-rail-toggle" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        <Icon name={folder.icon} />
        <span>Índice · {folder.items.length > 1 && leaf ? `${folder.title}, ${leaf[1]}` : folder.title}</span>
        <i aria-hidden="true">{menu ? '▴' : '▾'}</i>
      </button>
      <div className="atlas-rail-book">
        <p className="atlas-rail-brand">Lectio · Atlas</p>
        <ul>
          {FOLDERS.map((f) => {
            const single = f.items.length === 1
            const here = f.key === active
            const open = !single && (opened[f.key] ?? here)
            return (
              <li key={f.key} className={`atlas-folder${here ? ' is-active' : ''}`}>
                {single ? (
                  <Link className="atlas-folder-tab" to={href(f.items[0])} aria-current={here ? 'page' : undefined}>
                    <Icon name={f.icon} />
                    <span>{f.title}</span>
                  </Link>
                ) : (
                  <button type="button" className="atlas-folder-tab" aria-expanded={open} aria-controls={`atlas-folder-${f.key}`} onClick={() => setOpened((o) => ({ ...o, [f.key]: !open }))}>
                    <Icon name={f.icon} />
                    <span>{f.title}{f.key === 'revision' ? badge : null}</span>
                    <i aria-hidden="true">{open ? '▾' : '▸'}</i>
                  </button>
                )}
                {open && (
                  <ul id={`atlas-folder-${f.key}`} className="atlas-folder-leaves">
                    {f.items.map((i) => (
                      <li key={`${i[0]}:${i[2] || ''}`}>
                        <Link to={href(i)} aria-current={isHere(i, vista, category) ? 'page' : undefined}>
                          {i[1]}
                          {i[0] === 'hallazgos' ? badge : null}
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            )
          })}
        </ul>
      </div>
    </nav>
  )
}
