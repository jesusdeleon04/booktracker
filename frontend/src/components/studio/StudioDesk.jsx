import { useMemo } from 'react'
import { Link } from 'react-router'
import { BookOpen, Compass, Feather, Archive, PenLine } from 'lucide-react'
import Room from '../room/Room'
import { DESK_IMG, SHELF, deskCopy, deskObjects, sheetPlane } from '../../lib/studioDesk'
import './studioDesk.css'

const SCENE = { img: DESK_IMG, copy: { kicker: '', title: ['', ''], sub: '', sceneLabel: deskCopy.sceneLabel, groups: {} }, className: 'room-desk' }

const EASE = 'transform .28s cubic-bezier(.2,.75,.2,1)'

/** Una placa de latón envejecido: bisel, tornillos, texto grabado y sombra de apoyo; sigue la inclinación del objeto en que está. */
function Plaque({ x, y, w, h, rot = 0, skew = 0, lines, wood = false }) {
  const rows = Array.isArray(lines) ? lines : [lines]
  const fs = rows.length > 1 ? 8.6 : Math.min(10.5, (w - 18) / (rows[0].length * 0.64))
  const ty = (i) => (rows.length > 1 ? (i - 0.5) * 10.5 + 3.3 : 3.6)
  return (
    <g transform={`translate(${x} ${y}) rotate(${rot}) skewY(${skew})`} className="desk-plaque">
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="3" fill={wood ? 'url(#desk-wood)' : 'url(#desk-brass)'} filter="url(#desk-plaque-shadow)" />
      <rect x={-w / 2} y={-h / 2} width={w} height={h} rx="3" fill="url(#desk-brass-sheen)" />
      <rect x={-w / 2 + 0.6} y={-h / 2 + 0.6} width={w - 1.2} height={h - 1.2} rx="2.5" fill="none" stroke="rgba(255,236,180,.55)" strokeWidth="0.9" />
      <rect x={-w / 2 + 3} y={-h / 2 + 3} width={w - 6} height={h - 6} rx="1.5" fill="none" stroke="rgba(52,30,8,.6)" strokeWidth="0.8" />
      {[-1, 1].map((sx) => (
        <circle key={sx} cx={sx * (w / 2 - 5)} cy="0" r="1.1" fill="#5a3d16" opacity=".85" />
      ))}
      {rows.map((t, i) => (
        <g key={t}>
          <text className={`desk-plaque-t is-light${wood ? ' is-wood' : ''}`} x="0" y={ty(i) + 0.7} textAnchor="middle" fontSize={fs}>
            {t}
          </text>
          <text className={`desk-plaque-t${wood ? ' is-wood' : ''}`} x="0" y={ty(i)} textAnchor="middle" fontSize={fs}>
            {t}
          </text>
        </g>
      ))}
    </g>
  )
}

/** Un lomo con volumen: filetes, nervios, luz en los cantos y, al apuntarlo o elegirlo, sale hacia delante. */
function Spine({ s, hot }) {
  const out = s.active ? 6 : hot ? 4 : 0
  const back = s.depth === 2 && !s.active && !hot
  const { lines, fs } = s.fit || { lines: [s.label.toUpperCase()], fs: 9 }
  return (
    <g style={{ transform: `translate(${s.x}px, ${s.y - out}px)`, transition: EASE }} className={`desk-spine${s.active ? ' is-active' : ''}`}>
      <rect width={s.w} height={s.h} rx="2.5" fill={s.color} filter="url(#desk-leather)" />
      <rect width={s.w} height={s.h} rx="2.5" fill="url(#desk-spine-shade)" opacity=".7" />
      <rect width={s.w} height={s.h} rx="1.5" fill="url(#desk-spine-v)" />
      <rect width={s.w} height={s.h} rx="1.5" fill="#000" filter="url(#desk-grain)" opacity=".5" />
      <rect x="0.6" y="-2.6" width={s.w - 1.2} height="3" rx="1" fill="rgba(255,225,160,.35)" />
      <rect x={s.w - 1.2} y="1" width="1.2" height={s.h - 2} fill="rgba(0,0,0,.45)" />
      {/* filetes dorados y nervios (los resaltes del cuero) */}
      <rect y="8" width={s.w} height="2" fill="rgba(235,200,120,.55)" />
      <rect y="12.5" width={s.w} height="1" fill="rgba(235,200,120,.35)" />
      <rect y={s.h - 16} width={s.w} height="1" fill="rgba(235,200,120,.35)" />
      <rect y={s.h - 12} width={s.w} height="2" fill="rgba(235,200,120,.55)" />
      <rect y="17" width={s.w} height="1.6" fill="rgba(0,0,0,.28)" />
      <rect y={s.h - 21} width={s.w} height="1.6" fill="rgba(0,0,0,.28)" />
      {lines.map((l, i) => (
        <text
          key={l}
          className="desk-spine-t"
          fill={s.ink}
          fontSize={fs}
          transform={`translate(${s.w / 2 - (i - (lines.length - 1) / 2) * (fs * 1.25)} ${s.h / 2}) rotate(90)`}
          textAnchor="middle"
          dominantBaseline="central"
        >
          {l}
        </text>
      ))}
      {back && <rect width={s.w} height={s.h} rx="1.5" fill="#1a0f07" opacity=".3" />}
      {s.active && <rect x="0" y="0" width={s.w} height="3" fill="#e9c66f" opacity=".9" />}
    </g>
  )
}

/** Una hoja apoyada sobre la mesa, con el contorno exacto del papel de la imagen que tapa: borde nítido,
 *  sombra pegada al papel y, si se apunta, se levanta un poco. */
function Sheet({ s, hot }) {
  const { slot } = s
  const w = slot.w
  const pts = slot.quad.map((p) => p.join(',')).join(' ')
  const m = sheetPlane(slot).map((n) => +n.toFixed(4)).join(' ')
  const ty = 20 + s.lines.length * 13
  return (
    <g style={{ transform: hot ? 'translateY(-4px)' : 'translateY(0)', transition: EASE }} className="desk-sheet">
      <polygon points={pts} fill="url(#desk-paper)" stroke="rgba(120,90,50,.35)" strokeWidth=".6" strokeLinejoin="round" filter={hot ? 'url(#desk-shadow-hot)' : 'url(#desk-shadow)'} />
      <polygon points={pts} fill="url(#desk-paper-age)" />
      <g transform={`matrix(${m})`}>
        <text className={`desk-sheet-t${s.blank ? ' is-blank' : ''}`} x="12" y="20">
          {s.lines.map((l, i) => (
            <tspan key={i} x="12" dy={i ? 13 : 0}>
              {l}
            </tspan>
          ))}
        </text>
        <rect x="12" y={ty - 7} width={w - 24} height="0.9" fill="rgba(70,48,28,.35)" />
        <text className="desk-sheet-x" x="12" y={ty + 5}>
          {s.excerpt.map((l, i) => (
            <tspan key={i} x="12" dy={i ? 9 : 0}>
              {l}
            </tspan>
          ))}
        </text>
      </g>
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
export function DeskLayer({ model, lit, hotId = null }) {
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
            <stop offset="0" stopColor="#ecdcb9" />
            <stop offset="1" stopColor="#d6c196" />
          </linearGradient>
          <linearGradient id="desk-brass" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#cfae66" />
            <stop offset="1" stopColor="#a08040" />
          </linearGradient>
          <linearGradient id="desk-leather" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#3f2312" />
            <stop offset=".5" stopColor="#5a3220" />
            <stop offset="1" stopColor="#4c2a18" />
          </linearGradient>
          <filter id="desk-soft" x="-5%" y="-10%" width="110%" height="120%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <linearGradient id="desk-paper-age" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#7a5a2e" stopOpacity=".22" />
            <stop offset=".15" stopColor="#7a5a2e" stopOpacity="0" />
            <stop offset=".85" stopColor="#7a5a2e" stopOpacity="0" />
            <stop offset="1" stopColor="#7a5a2e" stopOpacity=".26" />
          </linearGradient>
          <linearGradient id="desk-wood" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#5d3a22" />
            <stop offset="1" stopColor="#3a2113" />
          </linearGradient>
          <filter id="desk-fine" x="-2%" y="-2%" width="104%" height="104%">
            <feGaussianBlur stdDeviation=".32" />
          </filter>
          <linearGradient id="desk-brass-sheen" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity=".16" />
            <stop offset=".5" stopColor="#fff" stopOpacity="0" />
            <stop offset="1" stopColor="#000" stopOpacity=".16" />
          </linearGradient>
          {/* cuero con relieve: la silueta del lomo, desenfocada, hace de mapa de alturas y la luz de la lámpara (arriba a la derecha) lo modela */}
          <filter id="desk-leather" x="-4%" y="-2%" width="108%" height="104%" colorInterpolationFilters="sRGB">
            <feTurbulence type="fractalNoise" baseFrequency=".85 .07" numOctaves="3" seed="3" result="grain" />
            <feGaussianBlur in="SourceAlpha" stdDeviation="3.4" result="round" />
            <feComposite in="round" in2="grain" operator="arithmetic" k1="0" k2="1" k3=".1" k4="0" result="h" />
            <feDiffuseLighting in="h" surfaceScale="7" diffuseConstant="1.1" lightingColor="#ffdca8" result="lit">
              <feDistantLight azimuth="315" elevation="46" />
            </feDiffuseLighting>
            <feComposite in="SourceGraphic" in2="lit" operator="arithmetic" k1="1.25" k2="0" k3="0" k4="0" result="shaded" />
            <feSpecularLighting in="h" surfaceScale="7" specularConstant=".55" specularExponent="24" lightingColor="#fff1d0" result="spec">
              <feDistantLight azimuth="315" elevation="46" />
            </feSpecularLighting>
            <feComposite in="spec" in2="SourceAlpha" operator="in" result="spec2" />
            <feComposite in="shaded" in2="spec2" operator="arithmetic" k1="0" k2="1" k3=".5" k4="0" />
          </filter>
          <filter id="desk-grain" x="0" y="0" width="100%" height="100%">
            <feTurbulence type="fractalNoise" baseFrequency=".9 .12" numOctaves="2" seed="7" result="n" />
            <feColorMatrix in="n" type="matrix" values="0 0 0 0 .15  0 0 0 0 .08  0 0 0 0 .03  0 0 0 .55 -.18" />
            <feComposite in2="SourceGraphic" operator="in" />
          </filter>
          <filter id="desk-plaque-shadow" x="-10%" y="-20%" width="125%" height="170%">
            <feDropShadow dx="1" dy="2.6" stdDeviation="1.8" floodColor="#140a03" floodOpacity=".75" />
          </filter>
          <filter id="desk-shadow-hot" x="-15%" y="-15%" width="135%" height="160%">
            <feDropShadow dx="1.5" dy="5" stdDeviation="2.6" floodColor="#140a03" floodOpacity=".55" />
          </filter>
          <filter id="desk-shadow" x="-10%" y="-10%" width="125%" height="135%">
            <feDropShadow dx="0.8" dy="1.6" stdDeviation="1.1" floodColor="#1a0e06" floodOpacity=".6" />
          </filter>
        </defs>
      )}
      {/* repisa: el fondo y el suelo se redibujan para que los lomos de la imagen no asomen detrás de los de verdad */}
      {model.spines.map((s) => (
        <g key={`sh-${s.id}`} className="desk-spine-shadow">
          {(() => {
            const up = s.active || hotId === `spine-${s.id}`
            return (
              <>
                <rect x={s.x + s.w - 1} y={s.y + 8 - (up ? 5 : 0)} width={up ? 15 : 10} height={s.h - 8} fill="url(#desk-cast)" />
                <ellipse cx={s.x + s.w / 2 + 5} cy={SHELF.bottom - 1} rx={s.w / 2 + (up ? 13 : 8)} ry={up ? 4.2 : 3} fill="#000" opacity={up ? 0.6 : 0.5} />
              </>
            )
          })()}
        </g>
      ))}
      <g filter="url(#desk-fine)">
      {model.spines.map((s) => (
        <Spine key={s.id} s={s} hot={hotId === `spine-${s.id}`} />
      ))}
      </g>
      <rect x={SHELF.x - 2} y={SHELF.top} width={SHELF.w + 4} height={SHELF.floor - SHELF.top + 15} fill="url(#desk-lamp)" style={{ mixBlendMode: 'screen' }} />
      <rect x={SHELF.x - 2} y={SHELF.bottom + 1} width={SHELF.w + 4} height="2" fill="rgba(255,220,160,.22)" />
      {[...model.sheets].reverse().map((s) => (
        <Sheet key={s.id} s={s} hot={hotId === `sheet-${s.id}`} />
      ))}
      <TypewriterPaper tw={model.typewriter} />
      <Plaque wood x={1022} y={645} w={112} h={22} rot={8} lines={deskCopy.plaques.book} />
      <Plaque wood x={583} y={414} w={112} h={34} rot={-2} skew={-3} lines={deskCopy.plaques.archive} />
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
