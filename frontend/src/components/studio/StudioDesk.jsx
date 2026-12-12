import { useMemo } from 'react'
import { Link } from 'react-router'
import { BookOpen, Compass, Feather, Archive, PenLine } from 'lucide-react'
import Room from '../room/Room'
import { DESK_IMG, SHELF, deskCopy, deskObjects } from '../../lib/studioDesk'
import './studioDesk.css'

const SCENE = { img: DESK_IMG, copy: { kicker: '', title: ['', ''], sub: '', sceneLabel: deskCopy.sceneLabel, groups: {} }, className: 'room-desk' }

/** Una placa de latón sobre la madera, con el texto nítido (el de la imagen es solo una pista). */
function Plaque({ x, y, w, h, rot = 0, lines }) {
  const rows = Array.isArray(lines) ? lines : [lines]
  const fs = rows.length > 1 ? 8.6 : Math.min(10.5, (w - 12) / (rows[0].length * 0.62))
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot})`} className="desk-plaque">
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="3" fill="url(#desk-brass)" />
      <rect x={-w / 2 + 1.5} y={-h / 2 + 1.5} width={w - 3} height={h - 3} rx="2" fill="none" stroke="rgba(60,34,10,.55)" strokeWidth="0.8" />
      {rows.map((t, i) => (
        <text key={t} className="desk-plaque-t" x="0" y={rows.length > 1 ? (i - 0.5) * 10.5 + 3.3 : 3.6} textAnchor="middle" fontSize={fs}>
          {t}
        </text>
      ))}
    </g>
  )
}

function Spine({ s }) {
  const dy = s.active ? -9 : 0
  const fs = clampFont(s.w)
  const cols = Math.max(3, Math.floor((s.h - 30) / (fs * 0.72)))
  const label = s.label.length > cols ? `${s.label.slice(0, cols - 1).trimEnd()}…` : s.label
  return (
    <g transform={`translate(${s.x} ${s.y + dy})`} className={`desk-spine${s.active ? ' is-active' : ''}`}>
      <rect width={s.w} height={s.h} rx="1.5" fill={s.color} />
      <rect width={s.w} height={s.h} rx="1.5" fill="url(#desk-spine-shade)" />
      <rect width={s.w} height={s.h} rx="1.5" fill="url(#desk-spine-v)" />
      <rect x="0.6" y="-2.6" width={s.w - 1.2} height="3" rx="1" fill="rgba(255,225,160,.35)" />
      <rect x={s.w - 1.2} y="1" width="1.2" height={s.h - 2} fill="rgba(0,0,0,.45)" />
      <rect x="0" y="9" width={s.w} height="2" fill="rgba(235,200,120,.5)" />
      <rect x="0" y="14" width={s.w} height="1" fill="rgba(235,200,120,.35)" />
      <rect x="0" y={s.h - 14} width={s.w} height="2" fill="rgba(235,200,120,.5)" />
      <text className="desk-spine-t" fill={s.ink} fontSize={fs} transform={`translate(${s.w / 2} ${s.h / 2}) rotate(90)`} textAnchor="middle" dominantBaseline="central">
        {label.toUpperCase()}
      </text>
      {s.active && <rect x="0" y="0" width={s.w} height="3" fill="#e9c66f" opacity=".9" />}
    </g>
  )
}

const clampFont = (w) => Math.max(8, Math.min(11, w * 0.42))

function Sheet({ s }) {
  const { slot } = s
  const w = slot.w
  const h = slot.h
  return (
    <g transform={`translate(${slot.cx} ${slot.cy}) rotate(${slot.rot}) skewX(-6)`} className="desk-sheet">
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="1.5" fill="url(#desk-paper)" filter="url(#desk-shadow)" />
      <rect x={-w / 2 + 6} y={-h / 2 + 6} width={w - 12} height={h - 12} fill="none" stroke="rgba(90,60,30,.12)" strokeWidth="0.6" />
      <text className={`desk-sheet-t${s.blank ? ' is-blank' : ''}`} x={-w / 2 + 11} y={-h / 2 + 19}>
        {s.lines.map((l, i) => (
          <tspan key={i} x={-w / 2 + 11} dy={i ? 12 : 0}>
            {l}
          </tspan>
        ))}
      </text>
      {[0, 1, 2].map((i) => (
        <rect key={i} x={-w / 2 + 11} y={-h / 2 + 46 + i * 9} width={w - 24 - (i === 2 ? 38 : 0)} height="1.4" fill="rgba(70,48,28,.22)" />
      ))}
    </g>
  )
}

/** La hoja que carga la máquina de escribir, en la perspectiva del papel de la imagen. */
function TypewriterPaper({ tw }) {
  return (
    <g transform="matrix(0.995 0.101 -0.42 0.91 858 321)" className="desk-paper">
      <rect x="0" y="0" width="148" height="80" fill="url(#desk-paper)" />
      {tw.empty ? (
        <text className="desk-type is-blank" x="16" y="30">
          <tspan x="16">{deskCopy.blankSheet}</tspan>
          <tspan x="16" dy="12">
            para empezar…
          </tspan>
        </text>
      ) : (
        <text className="desk-type" x="16" y="14">
          <tspan x="16" className="is-title">
            {tw.title.length > 20 ? `${tw.title.slice(0, 19).trimEnd()}…` : tw.title}
          </tspan>
          {tw.lines.map((l, i) => (
            <tspan key={i} x="16" dy="11.5">
              {l}
            </tspan>
          ))}
        </text>
      )}
    </g>
  )
}

/** Todo lo que cambia con los datos, dibujado sobre la imagen: los lomos, las hojas, el papel de la máquina y las placas. */
export function DeskLayer({ model, lit }) {
  return (
    <g className="desk-layer" aria-hidden="true" pointerEvents="none">
      {!lit && (
        <defs>
          <linearGradient id="desk-spine-shade" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity=".55" />
            <stop offset=".16" stopColor="#fff" stopOpacity=".2" />
            <stop offset=".45" stopColor="#fff" stopOpacity=".03" />
            <stop offset=".85" stopColor="#000" stopOpacity=".28" />
            <stop offset="1" stopColor="#000" stopOpacity=".65" />
          </linearGradient>
          <linearGradient id="desk-spine-v" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity=".35" />
            <stop offset=".12" stopColor="#000" stopOpacity="0" />
            <stop offset=".8" stopColor="#000" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity=".5" />
          </linearGradient>
          <linearGradient id="desk-cast" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity=".6" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="desk-top-shadow" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#000" stopOpacity=".75" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="desk-side-shadow" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#000" stopOpacity=".6" />
            <stop offset="1" stopColor="#000" stopOpacity="0" />
          </linearGradient>
          <radialGradient id="desk-lamp" cx="0.95" cy="0.55" r="0.8">
            <stop offset="0" stopColor="#ffc46e" stopOpacity=".34" />
            <stop offset="1" stopColor="#ffc46e" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="desk-back" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#130b06" />
            <stop offset="1" stopColor="#241509" />
          </linearGradient>
          <linearGradient id="desk-floor" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#4a2e1b" />
            <stop offset="1" stopColor="#6b4529" />
          </linearGradient>
          <linearGradient id="desk-paper" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#f3e8cf" />
            <stop offset="1" stopColor="#e0cfa9" />
          </linearGradient>
          <linearGradient id="desk-brass" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#d9b36a" />
            <stop offset="1" stopColor="#8d6a2f" />
          </linearGradient>
          <linearGradient id="desk-leather" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#3f2312" />
            <stop offset=".5" stopColor="#5a3220" />
            <stop offset="1" stopColor="#4c2a18" />
          </linearGradient>
          <filter id="desk-soft" x="-5%" y="-10%" width="110%" height="120%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <filter id="desk-shadow" x="-10%" y="-10%" width="125%" height="135%">
            <feDropShadow dx="1.5" dy="3" stdDeviation="2.2" floodColor="#1a0e06" floodOpacity=".55" />
          </filter>
        </defs>
      )}
      {/* repisa: el fondo y el suelo se redibujan para que los lomos de la imagen no asomen detrás de los de verdad */}
      <rect x={SHELF.x - 2} y={SHELF.top} width={SHELF.w + 4} height={SHELF.floor - SHELF.top} fill="url(#desk-back)" />
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <rect key={i} x={SHELF.x + 52 + i * 56} y={SHELF.top} width="1.4" height={SHELF.floor - SHELF.top} fill="rgba(0,0,0,.35)" />
      ))}
      <rect x={SHELF.x - 2} y={SHELF.floor} width={SHELF.w + 4} height={SHELF.bottom + 5 - SHELF.floor} fill="url(#desk-floor)" />
      {/* profundidad: la repisa proyecta sombra desde arriba y desde la izquierda, y cada libro sobre el suelo y sobre su vecino */}
      <rect x={SHELF.x - 2} y={SHELF.top} width={SHELF.w + 4} height="38" fill="url(#desk-top-shadow)" />
      <rect x={SHELF.x - 2} y={SHELF.top} width="34" height={SHELF.floor - SHELF.top} fill="url(#desk-side-shadow)" />
      {model.spines.map((s) => (
        <g key={`sh-${s.id}`}>
          <rect x={s.x + s.w - 1} y={s.y + 8 - (s.active ? 9 : 0)} width="11" height={s.h - 8} fill="url(#desk-cast)" />
          <ellipse cx={s.x + s.w / 2 + 5} cy={SHELF.bottom - 1} rx={s.w / 2 + 9} ry="3.2" fill="#000" opacity=".5" />
        </g>
      ))}
      {model.spines.map((s) => (
        <Spine key={s.id} s={s} />
      ))}
      <rect x={SHELF.x - 2} y={SHELF.top} width={SHELF.w + 4} height={SHELF.floor - SHELF.top + 15} fill="url(#desk-lamp)" style={{ mixBlendMode: 'screen' }} />
      <rect x={SHELF.x - 2} y={SHELF.bottom + 1} width={SHELF.w + 4} height="2" fill="rgba(255,220,160,.22)" />
      {/* la carpeta de cuero se repinta bajo las hojas, para que las de la imagen no asomen por los huecos vacíos */}
      <polygon points="136,514 300,462 430,460 520,472 522,542 420,556 382,576 300,573 226,562 150,570" fill="url(#desk-leather)" filter="url(#desk-soft)" />
      <polygon points="150,520 300,470 430,468 510,480 508,486 430,476 300,478 156,526" fill="rgba(255,200,140,.10)" filter="url(#desk-soft)" />
      {[...model.sheets].reverse().map((s) => (
        <Sheet key={s.id} s={s} />
      ))}
      <TypewriterPaper tw={model.typewriter} />
      <Plaque x={370} y={84} w={116} h={38} lines={deskCopy.plaques.shelf} />
      <Plaque x={1117} y={78} w={68} h={22} lines={deskCopy.plaques.atlas} />
      <Plaque x={1094} y={394} w={146} h={34} rot={9} lines={deskCopy.plaques.typewriter} />
      <Plaque x={1167} y={558} w={108} h={24} rot={5} lines={deskCopy.plaques.ink} />
      <Plaque x={1022} y={645} w={112} h={22} rot={8} lines={deskCopy.plaques.book} />
      <Plaque x={583} y={414} w={112} h={34} rot={-3} lines={deskCopy.plaques.archive} />
    </g>
  )
}

/** Móvil: la mesa pequeña, el libro elegido y todo lo demás como tarjetas grandes con la etiqueta siempre a la vista. */
function DeskCards({ model, act }) {
  const { typewriter: tw } = model
  return (
    <div className="desk-cards">
      <div className="room-frame room-mini" style={{ aspectRatio: `${DESK_IMG.w} / ${DESK_IMG.h}` }} aria-hidden="true">
        <img className="room-img" src={DESK_IMG.src} alt="" width={DESK_IMG.w} height={DESK_IMG.h} decoding="async" draggable="false" />
        <svg className="room-hs" viewBox={`0 0 ${DESK_IMG.w} ${DESK_IMG.h}`} aria-hidden="true">
          <DeskLayer model={model} lit={false} />
        </svg>
        <div className="room-light" />
      </div>

      <section aria-label="Elegir libro" className="desk-block">
        <p className="kicker desk-kicker">Elegir libro</p>
        <div className="desk-chips" role="group" aria-label="Libros">
          {model.spines
            .filter((s) => !s.more)
            .map((s) => (
              <button key={s.id} type="button" className="desk-chip" aria-pressed={s.active} onClick={() => act.pick(s.id)}>
                <span className="desk-chip-dot" style={{ background: s.color }} aria-hidden="true" />
                <span className="desk-chip-name">{s.label}</span>
              </button>
            ))}
          {model.spines.some((s) => s.more) && (
            <button type="button" className="desk-chip" onClick={act.library}>
              <span className="desk-chip-name">Ver todos</span>
            </button>
          )}
          {!model.spines.length && (
            <button type="button" className="desk-chip" onClick={act.manage}>
              <span className="desk-chip-name">Crear el primer libro</span>
            </button>
          )}
        </div>
      </section>

      <Link to={tw.to} className="desk-type-card">
        <span className="desk-type-kicker">Seguir escribiendo →</span>
        <span className="desk-type-title">{tw.empty ? deskCopy.blankSheet : tw.title}</span>
        <span className="desk-type-text">{tw.empty ? 'Empieza el primer escrito de este libro.' : tw.lines.join(' ')}</span>
      </Link>

      <section aria-label={`Hojas de ${model.bookName}`} className="desk-block">
        <p className="kicker desk-kicker">Hojas de «{model.bookName}»</p>
        <ul className="desk-sheets">
          {model.sheets.map((s) => (
            <li key={s.id}>
              <Link to={s.to} className="desk-sheet-card">
                <span className="desk-sheet-title">{s.title}</span>
                <span className="desk-sheet-meta">{s.blank ? 'Empieza este libro' : `${s.words.toLocaleString('es-ES')} palabras`}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <div className="desk-actions">
        {model.routes.book ? (
          <Link to={model.routes.book} className="desk-action">
            <BookOpen size={18} aria-hidden="true" /> Abrir libro
          </Link>
        ) : (
          <button type="button" className="desk-action" onClick={act.manage}>
            <BookOpen size={18} aria-hidden="true" /> Abrir libro
          </button>
        )}
        <Link to={model.routes.new} className="desk-action">
          <Feather size={18} aria-hidden="true" /> Nuevo escrito
        </Link>
        {model.routes.atlas ? (
          <Link to={model.routes.atlas} className="desk-action">
            <Compass size={18} aria-hidden="true" /> Atlas
          </Link>
        ) : (
          <button type="button" className="desk-action" onClick={act.manage}>
            <Compass size={18} aria-hidden="true" /> Atlas
          </button>
        )}
        <button type="button" className="desk-action" onClick={act.archive}>
          <Archive size={18} aria-hidden="true" /> Borradores y archivo
        </button>
      </div>
      <p className="desk-foot">
        <PenLine size={13} aria-hidden="true" /> Todo lo que ves son tus propios escritos; nada se redacta por ti.
      </p>
    </div>
  )
}

/**
 * El escritorio del Estudio. Recibe el modelo (lib/studioDesk.js) y las acciones de la página:
 * `pick(id)` elige libro, `archive()` abre los escritos sueltos, `library()` baja a la biblioteca completa y `manage()` abre los libros.
 */
export default function StudioDesk({ model, act }) {
  const objects = useMemo(() => deskObjects(model, act), [model, act])
  const layer = useMemo(() => (opts) => <DeskLayer model={model} {...opts} />, [model])
  return (
    <section className="studio-desk" aria-label="Escritorio del estudio">
      <Room objects={objects} scene={SCENE} layer={layer} head={false} cards={<DeskCards model={model} act={act} />} />
    </section>
  )
}
