import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router'
import { atlasApi } from '../../lib/atlas/api'
import { useAtlasRevision } from '../../lib/atlas/revision'
import { forceLayout } from '../../lib/atlas/geometry'
import { values } from '../../lib/atlas/vocab'
import { BASE_REL, relationLabel, useAtlasConfig } from './Editing'
import { kindLabel } from './Cards'
import AtlasSelect from './AtlasSelect'
import './canvas.css'

/** One silhouette per kind of card, centred on (0,0): the shape says what it is before the name does. */
export const SHAPES = {
  personaje: 'M0-28A28 28 0 1 1 0 28A28 28 0 1 1 0-28Z',
  lugar: 'M-16-28H16L32 0L16 28H-16L-32 0Z',
  hito: 'M-32-22H32L22 0L32 22H-32Z',
  tema: 'M-28-26H28V4C28 18 14 26 0 32C-14 26-28 18-28 4Z',
  simbolo: 'M0-34L32 24H-32Z',
  idea: 'M-20-18C-12-34 14-32 20-18C38-16 38 16 20 18C14 32-14 32-20 18C-38 16-38-16-20-18Z',
  concepto: 'M0-32L32 0L0 32L-32 0Z',
  nota: 'M-26-28H12L26-14V28H-26ZM12-28V-14H26',
  sin_asignar: 'M-26-26H26V26H-26Z',
}
const SHAPE_NAMES = { personaje: 'Círculo', lugar: 'Hexágono', hito: 'Flecha', tema: 'Escudo', simbolo: 'Triángulo', idea: 'Nube', concepto: 'Rombo', nota: 'Hoja', sin_asignar: 'Cuadrado' }
const MARK = { author_written: ['◆', 'Escrito por ti'], generated_confirmed: ['●', 'Confirmado por ti'], generated_unconfirmed: ['○', 'Generado sin confirmar'] }

const load = (key, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(key)) || fallback
  } catch {
    return fallback
  }
}
const store = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* the arrangement is a convenience of this browser */
  }
}

// where the author was looking, kept while a card is open so that coming back changes nothing
const left = new Map()

/** The whole work on one canvas: every card with its own shape, every tie, the author's constellations, all by hand. */
export default function LivingCanvas({ bookId, cards = [], layer = 'todo', onOpen, onChanged }) {
  const rev = useAtlasRevision(bookId)
  const cfg = useAtlasConfig(bookId)
  const [rels, setRels] = useState([])
  const [turn, setTurn] = useState(0)
  const [placed, setPlaced] = useState(() => load(`atlas-canvas-${bookId}`, {}))
  const [pins, setPins] = useState(() => load(`atlas-pins-${bookId}`, []))
  const [view, setView] = useState(() => left.get(bookId)?.view || { x: 0, y: 0, k: 0.8 })
  const [sel, setSel] = useState(() => left.get(bookId)?.sel ?? null)
  const [hover, setHover] = useState(null)
  const [edge, setEdge] = useState(null)
  const [act, setAct] = useState(null) // { type: 'pan' | 'node' | 'link' | 'group', ... }
  const [linking, setLinking] = useState(null)
  const [offKinds, setOffKinds] = useState(() => left.get(bookId)?.offKinds || [])
  const [offOrigins, setOffOrigins] = useState(() => left.get(bookId)?.offOrigins || [])
  const [onlyGroup, setOnlyGroup] = useState(() => left.get(bookId)?.onlyGroup ?? null)
  const [quotes, setQuotes] = useState([])
  const [msg, setMsg] = useState('')
  const [looks, setLooks] = useState(() => load(`atlas-looks-${bookId}`, {}))
  const [hidden, setHidden] = useState(() => load(`atlas-hidden-${bookId}`, []))
  const [views, setViews] = useState(() => load(`atlas-views-${bookId}`, []))
  const [names, setNames] = useState(false)
  const svg = useRef(null)
  const touches = useRef(new Map())

  useEffect(() => {
    let live = true
    atlasApi.relations?.(bookId)?.then((d) => live && setRels(d?.relations || d || [])).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, rev, turn])
  useEffect(() => {
    setQuotes([])
    if (sel == null) return undefined
    let live = true
    atlasApi.quotes?.(bookId, sel)?.then((d) => live && setQuotes(d?.quotes || [])).catch(() => {})
    return () => {
      live = false
    }
  }, [bookId, sel])

  const byId = useMemo(() => Object.fromEntries(cards.map((c) => [c.id, c])), [cards])
  const groups = (cfg.groups || []).filter((g) => g.type === 'fichas')
  const auto = useMemo(() => {
    const side = Math.max(900, Math.sqrt(cards.length) * 280)
    return forceLayout(cards.map((c) => ({ id: c.id })), rels.map((r) => ({ source: r.sourceId, target: r.targetId })), { width: side, height: side * 0.65 })
  }, [cards, rels])
  const pos = (i) => {
    if (act?.moved && act.type === 'node' && act.id === i) return { x: act.x, y: act.y }
    if (act?.moved && act.type === 'group' && act.from[i]) return { x: act.from[i].x + act.dx, y: act.from[i].y + act.dy }
    return placed[i] || auto[i] || { x: 0, y: 0 }
  }

  const layered = (row) => layer === 'todo' || (layer === 'gen') === (row.origin === 'generated_unconfirmed')
  const members = onlyGroup && new Set(groups.find((g) => g.key === onlyGroup)?.members || [])
  const shown = cards.filter((c) => !hidden.includes(c.id) && !offKinds.includes(c.kind) && !offOrigins.includes(c.origin) && layered(c) && (!members || members.has(c.id)))
  const ids = new Set(shown.map((c) => c.id))
  const ties = rels.filter((r) => ids.has(r.sourceId) && ids.has(r.targetId) && layered(r))
  const focus = hover ?? sel
  const near = focus == null ? null : new Set([focus, ...ties.flatMap((r) => (r.sourceId === focus ? [r.targetId] : r.targetId === focus ? [r.sourceId] : []))])

  const toScreen = (e) => {
    const r = svg.current?.getBoundingClientRect()
    return r?.width ? { x: e.clientX - r.left, y: e.clientY - r.top } : { x: e.clientX || 0, y: e.clientY || 0 }
  }
  const toWorld = (e) => {
    const p = toScreen(e)
    return { x: (p.x - view.x) / view.k, y: (p.y - view.y) / view.k }
  }
  const zoom = (factor, at) => setView((v) => {
    const k = Math.min(2.5, Math.max(0.15, v.k * factor))
    const c = at || { x: (svg.current?.clientWidth || 800) / 2, y: (svg.current?.clientHeight || 600) / 2 }
    return { k, x: c.x - ((c.x - v.x) / v.k) * k, y: c.y - ((c.y - v.y) / v.k) * k }
  })
  const frame = () => {
    const box = svg.current
    if (!box?.clientWidth || !shown.length) return
    const xs = shown.map((c) => pos(c.id).x)
    const ys = shown.map((c) => pos(c.id).y)
    const [x0, x1, y0, y1] = [Math.min(...xs) - 90, Math.max(...xs) + 90, Math.min(...ys) - 70, Math.max(...ys) + 90]
    const k = Math.min(1.3, Math.max(0.15, Math.min(box.clientWidth / (x1 - x0), box.clientHeight / (y1 - y0))))
    setView({ k, x: box.clientWidth / 2 - ((x0 + x1) / 2) * k, y: box.clientHeight / 2 - ((y0 + y1) / 2) * k })
  }
  // frame the whole work once the cards and their ties are here
  const framed = useRef('')
  const back = useRef(left.has(bookId))
  useEffect(() => {
    left.set(bookId, { view, sel, offKinds, offOrigins, onlyGroup })
  }, [bookId, view, sel, offKinds, offOrigins, onlyGroup])
  useEffect(() => {
    if (back.current) return
    const what = `${cards.length}:${rels.length > 0}`
    if (!shown.length || framed.current === what || Object.keys(placed).length >= cards.length) {
      if (!framed.current && shown.length) frame()
      framed.current = framed.current || what
      return
    }
    framed.current = what
    frame()
  }, [cards.length, rels.length])
  useEffect(() => {
    const el = svg.current
    if (!el) return undefined
    const wheel = (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)), toScreen(e))
    }
    el.addEventListener('wheel', wheel, { passive: false })
    return () => el.removeEventListener('wheel', wheel)
  }, [])

  const run = async (fn, text) => {
    try {
      await fn()
      setMsg(text)
      setTurn((t) => t + 1)
      onChanged?.()
    } catch (e) {
      setMsg(e?.message || 'No se pudo.')
    }
  }
  const name = (i) => byId[i]?.name || '?'
  const connect = (a, b) => {
    setLinking(null)
    if (a === b) return
    run(async () => {
      const r = await atlasApi.createRelation(bookId, { sourceId: a, targetId: b, type: 'coaparece' })
      setSel(null)
      setEdge(r?.id ?? null)
    }, `«${name(a)}» y «${name(b)}» quedan unidos. Di qué los une.`)
  }
  const capture = (e) => e.target.releasePointerCapture?.(e.pointerId)
  const down = (e) => {
    capture(e)
    const p = toScreen(e)
    touches.current.set(e.pointerId, p)
    setAct({ type: 'pan', sx: p.x, sy: p.y, vx: view.x, vy: view.y, moved: false })
  }
  const move = (e) => {
    if (touches.current.has(e.pointerId) && touches.current.size === 2) {
      const before = [...touches.current.values()]
      touches.current.set(e.pointerId, toScreen(e))
      const after = [...touches.current.values()]
      const d = (l) => Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) || 1
      zoom(d(after) / d(before), { x: (after[0].x + after[1].x) / 2, y: (after[0].y + after[1].y) / 2 })
      return
    }
    if (!act) return
    const s = toScreen(e)
    const w = toWorld(e)
    if (act.type === 'pan') {
      const dx = s.x - act.sx
      const dy = s.y - act.sy
      setView((v) => ({ ...v, x: act.vx + dx, y: act.vy + dy }))
      if (!act.moved && Math.hypot(dx, dy) > 4) setAct({ ...act, moved: true })
    } else if (act.type === 'link') setAct({ ...act, to: w })
    else if (act.type === 'node') setAct({ ...act, x: w.x - act.ox, y: w.y - act.oy, moved: act.moved || Math.hypot(s.x - act.sx, s.y - act.sy) > 5 })
    else setAct({ ...act, dx: w.x - act.wx, dy: w.y - act.wy, moved: true })
  }
  const up = (e) => {
    touches.current.delete(e.pointerId)
    if (!act) return
    setAct(null)
    if (act.type === 'pan') {
      if (!act.moved) {
        setSel(null)
        setEdge(null)
      }
    } else if (act.type === 'link') {
      const w = toWorld(e)
      const over = shown.find((c) => Math.hypot(pos(c.id).x - w.x, pos(c.id).y - w.y) < 42)
      if (over && over.id !== act.id) connect(act.id, over.id)
    } else if (act.moved) {
      // the first hand move fixes the whole picture, so that nothing else jumps under the author
      const next = { ...Object.fromEntries(cards.map((c) => [c.id, placed[c.id] || auto[c.id]])), ...placed }
      if (act.type === 'node') next[act.id] = { x: act.x, y: act.y }
      else for (const [i, p] of Object.entries(act.from)) next[i] = { x: p.x + act.dx, y: p.y + act.dy }
      setPlaced(next)
      store(`atlas-canvas-${bookId}`, next)
    }
  }
  const pick = (i) => {
    if (linking != null && linking !== i) return connect(linking, i)
    setEdge(null)
    setSel(i)
  }
  const rearrange = () => {
    back.current = false
    const next = Object.fromEntries(pins.filter((i) => byId[i]).map((i) => [i, pos(i)]))
    setPlaced(next)
    store(`atlas-canvas-${bookId}`, next)
    framed.current = ''
  }
  const togglePin = (i) => {
    const has = pins.includes(i)
    const next = has ? pins.filter((x) => x !== i) : [...pins, i]
    setPins(next)
    store(`atlas-pins-${bookId}`, next)
    if (!has) {
      const at = { ...placed, [i]: pos(i) }
      setPlaced(at)
      store(`atlas-canvas-${bookId}`, at)
    }
  }
  const saveGroups = (next, text) => run(() => atlasApi.putConfig(bookId, { groups: next }), text)
  const toggleMember = (g, i) => saveGroups((cfg.groups || []).map((x) => (x.key === g.key ? { ...x, members: x.members.includes(i) ? x.members.filter((m) => m !== i) : [...x.members, i] } : x)), 'Constelación guardada.')
  const toggle = (list, set, v) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

  const card = sel != null && byId[sel]
  const lookOf = (c) => ({ ...looks.kinds?.[c.kind], ...looks.cards?.[c.id] })
  const setLook = (scope, key, patch) => {
    const next = { ...looks, [scope]: { ...looks[scope], [key]: patch && { ...looks[scope]?.[key], ...patch } } }
    setLooks(next)
    store(`atlas-looks-${bookId}`, next)
  }
  const hide = (list) => {
    setHidden(list)
    store(`atlas-hidden-${bookId}`, list)
  }
  const keepViews = (list) => {
    setViews(list)
    store(`atlas-views-${bookId}`, list)
  }
  const openView = (v) => {
    setPlaced(v.placed)
    store(`atlas-canvas-${bookId}`, v.placed)
    hide(v.hidden || [])
    setOffKinds(v.offKinds || [])
    setOffOrigins(v.offOrigins || [])
    setOnlyGroup(v.onlyGroup ?? null)
    if (v.view) setView(v.view)
  }
  const exportAll = () => {
    const data = { libro: bookId, fichas: cards.map(({ id, name, kind, origin }) => ({ id, name, kind, origin })), vinculos: rels, constelaciones: groups, lienzo: { placed, pins, hidden, looks, views } }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    a.download = `redes-libro-${bookId}.json`
    a.click()
    URL.revokeObjectURL(a.href)
  }
  const restore = async (file) => {
    try {
      const l = JSON.parse(await file.text()).lienzo
      const lists = [['canvas', l.placed, setPlaced], ['pins', l.pins, setPins], ['hidden', l.hidden, setHidden], ['looks', l.looks, setLooks], ['views', l.views, setViews]]
      for (const [key, value, set] of lists) {
        if (!value) continue
        set(value)
        store(`atlas-${key}-${bookId}`, value)
      }
      setMsg('Disposición recuperada del respaldo. Las fichas y los vínculos no se tocan.')
    } catch {
      setMsg('Ese archivo no es un respaldo de tus redes.')
    }
  }
  const rel = rels.find((r) => r.id === edge)
  const own = (cfg.relationTypes || []).filter((t) => !t.hidden)
  const tag = rel && cfg.relationTags?.[String(rel.id)]
  const tieLabel = (r) => (cfg.relationTags?.[String(r.id)] ? relationLabel(r, cfg) : r.label || (r.type === 'coaparece' ? '' : BASE_REL[r.type] || r.type))
  const filtered = offKinds.length + offOrigins.length + (onlyGroup ? 1 : 0)

  return (
    <div className="atlas-living">
      <form className="atlas-new-event" aria-label="Nueva ficha en el lienzo" onSubmit={(e) => {
        e.preventDefault()
        const form = e.currentTarget
        const n = form.elements.namedItem('titulo').value.trim()
        const kind = form.elements.namedItem('kind').value
        if (!n) return
        form.reset()
        run(() => atlasApi.createEntity(bookId, { name: n, kind }), `«${n}» ya está en el lienzo.`)
      }}>
        <input autoComplete="off" name="titulo" maxLength={200} placeholder="Nueva en el lienzo…" aria-label="Nombre para poner en el lienzo" />
        <AtlasSelect name="kind" aria-label="Forma en el lienzo" defaultValue="personaje">
          {Object.keys(SHAPES).filter((k) => k !== 'sin_asignar').map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}
        </AtlasSelect>
        <button type="submit" className="atlas-btn is-primary">+ Poner</button>
      </form>
      <div className="atlas-canvas-stage">
        <svg ref={svg} className="atlas-canvas-svg" role="group" aria-label="Lienzo de la obra" onPointerDown={down} onPointerMove={move} onPointerUp={up}
          onPointerCancel={up} onPointerLeave={() => { touches.current.clear(); setAct(null) }}>
          <g transform={`translate(${view.x} ${view.y}) scale(${view.k})`}>
            {groups.map((g) => {
              const inside = g.members.filter((i) => ids.has(i))
              if (!inside.length) return null
              const xs = inside.map((i) => pos(i).x)
              const ys = inside.map((i) => pos(i).y)
              const cx = (Math.min(...xs) + Math.max(...xs)) / 2
              const cy = (Math.min(...ys) + Math.max(...ys)) / 2
              const rx = (Math.max(...xs) - Math.min(...xs)) / 2 + 80
              const ry = (Math.max(...ys) - Math.min(...ys)) / 2 + 80
              return (
                <g key={g.key} className="atlas-region">
                  <ellipse cx={cx} cy={cy} rx={rx} ry={ry} />
                  <text x={cx} y={cy - ry - 8} textAnchor="middle" onPointerDown={(e) => {
                    e.stopPropagation()
                    capture(e)
                    const w = toWorld(e)
                    setAct({ type: 'group', wx: w.x, wy: w.y, dx: 0, dy: 0, from: Object.fromEntries(inside.map((i) => [i, pos(i)])) })
                  }}>✦ {g.label}</text>
                </g>
              )
            })}
            {ties.map((r) => {
              const a = pos(r.sourceId)
              const b = pos(r.targetId)
              const d = Math.hypot(b.x - a.x, b.y - a.y) || 1
              const ux = (b.x - a.x) / d
              const uy = (b.y - a.y) / d
              const [x1, y1, x2, y2] = [a.x + ux * 34, a.y + uy * 34, b.x - ux * 38, b.y - uy * 38]
              const lit = near && (r.sourceId === focus || r.targetId === focus)
              return (
                <g key={r.id} className={`atlas-tie${lit || edge === r.id ? ' is-lit' : ''}${near && !lit ? ' is-dim' : ''}${r.origin === 'generated_unconfirmed' ? ' is-pending' : ''}`}
                  role="button" tabIndex={0} aria-label={`Vínculo: ${name(r.sourceId)} y ${name(r.targetId)}`}
                  onPointerDown={(e) => e.stopPropagation()} onClick={() => { setSel(null); setEdge(r.id) }} onKeyDown={(e) => e.key === 'Enter' && setEdge(r.id)}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} className="hit" />
                  <line x1={x1} y1={y1} x2={x2} y2={y2} className="line" />
                  {r.directed && <path className="head" d="M0 0L-11-5V5Z" transform={`translate(${x2} ${y2}) rotate(${(Math.atan2(uy, ux) * 180) / Math.PI})`} />}
                  {tieLabel(r) && (names || edge === r.id || lit) && <text x={(x1 + x2) / 2} y={(y1 + y2) / 2 - 5} textAnchor="middle">{tieLabel(r)}</text>}
                </g>
              )
            })}
            {act?.type === 'link' && act.to && <line x1={pos(act.id).x} y1={pos(act.id).y} x2={act.to.x} y2={act.to.y} className="atlas-causal-drawing" />}
            {shown.map((c) => {
              const p = pos(c.id)
              const [mark, origin] = MARK[c.origin] || MARK.generated_unconfirmed
              const look = lookOf(c)
              return (
                <g key={c.id} transform={`translate(${p.x} ${p.y})`} className={`atlas-piece is-${c.kind} from-${c.origin}${near && !near.has(c.id) ? ' is-dim' : ''}${sel === c.id ? ' is-on' : ''}`}
                  onPointerEnter={() => setHover(c.id)} onPointerLeave={() => setHover(null)}>
                  <g role="button" tabIndex={0} aria-pressed={sel === c.id} aria-label={`En el lienzo: ${c.name}, ${kindLabel(c.kind)}`}
                    onPointerDown={(e) => {
                      e.stopPropagation()
                      capture(e)
                      const w = toWorld(e)
                      const s = toScreen(e)
                      setAct({ type: 'node', id: c.id, x: p.x, y: p.y, ox: w.x - p.x, oy: w.y - p.y, sx: s.x, sy: s.y, moved: false })
                    }}
                    onClick={() => pick(c.id)} onDoubleClick={() => onOpen?.(c)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), pick(c.id))}>
                    <path d={SHAPES[look.shape] || SHAPES[c.kind] || SHAPES.sin_asignar} className="shape" style={{ fill: look.fill, stroke: look.stroke }} />
                    <text y="6" textAnchor="middle" className="initial">{(c.name || '?').trim().charAt(0).toUpperCase()}</text>
                    <text y="50" textAnchor="middle" className="title">{c.name.length > 24 ? `${c.name.slice(0, 23)}…` : c.name}</text>
                    <text x="26" y="-22" className="mark">{mark}{pins.includes(c.id) ? ' 📌' : ''}</text>
                    <title>{`${c.name} · ${kindLabel(c.kind)} · ${origin}`}</title>
                  </g>
                  <circle cx="34" cy="0" r="8" className="anchor" aria-hidden="true" onPointerDown={(e) => {
                    e.stopPropagation()
                    capture(e)
                    setAct({ type: 'link', id: c.id, to: null })
                  }} />
                </g>
              )
            })}
          </g>
        </svg>

        <div className="atlas-canvas-tools">
          <button type="button" aria-label="Acercar" onClick={() => zoom(1.25)}>＋</button>
          <button type="button" aria-label="Alejar" onClick={() => zoom(0.8)}>－</button>
          <button type="button" onClick={frame}>Encuadrar</button>
          <button type="button" onClick={rearrange}>Reacomodar</button>
          <button type="button" aria-pressed={names} onClick={() => setNames(!names)}>{names ? 'Ocultar nombres de líneas' : 'Nombres de líneas'}</button>
          <details className="atlas-canvas-filters">
            <summary>Traer o guardar{hidden.length ? ` (${hidden.length} fuera)` : ''}</summary>
            <div>
              {hidden.length > 0 && <span className="atlas-eyebrow">Fuera del lienzo · toca para traer</span>}
              {cards.filter((c) => hidden.includes(c.id)).map((c) => <button key={c.id} type="button" onClick={() => hide(hidden.filter((i) => i !== c.id))}>+ {c.name}</button>)}
              <span className="atlas-eyebrow">Vistas guardadas</span>
              {views.map((v, i) => (
                <span key={v.name} className="kind-row">
                  <button type="button" onClick={() => openView(v)}>{v.name}</button>
                  <button type="button" aria-label={`Borrar la vista ${v.name}`} onClick={() => keepViews(views.filter((_, j) => j !== i))}>×</button>
                </span>
              ))}
              <form onSubmit={(e) => {
                e.preventDefault()
                const form = e.currentTarget
                const label = form.elements.namedItem('view').value.trim()
                if (!label) return
                form.reset()
                const all = Object.fromEntries(cards.map((c) => [c.id, pos(c.id)]))
                keepViews([...views.filter((v) => v.name !== label), { name: label, placed: all, hidden, offKinds, offOrigins, onlyGroup, view }])
                setMsg(`Vista «${label}» guardada.`)
              }}>
                <input autoComplete="off" type="text" name="view" maxLength={40} placeholder="Guardar esta vista como… (Intro)" aria-label="Guardar vista" />
              </form>
              <button type="button" onClick={exportAll}>Exportar respaldo</button>
              <label className="atlas-eyebrow">Recuperar disposición <input type="file" accept="application/json" onChange={(e) => e.target.files[0] && restore(e.target.files[0])} /></label>
            </div>
          </details>
          <details className="atlas-canvas-filters">
            <summary>Capas del lienzo{filtered ? ` (${filtered})` : ''}</summary>
            <div>
              <span className="atlas-eyebrow">Tipo</span>
              {[...new Set(cards.map((c) => c.kind))].map((k) => <button key={k} type="button" aria-pressed={!offKinds.includes(k)} onClick={() => toggle(offKinds, setOffKinds, k)}>{kindLabel(k)}</button>)}
              <span className="atlas-eyebrow">Autoría</span>
              {Object.entries(MARK).map(([k, [m, t]]) => <button key={k} type="button" aria-pressed={!offOrigins.includes(k)} onClick={() => toggle(offOrigins, setOffOrigins, k)}>{m} {t}</button>)}
              <span className="atlas-eyebrow">Aspecto por tipo</span>
              {[...new Set(cards.map((c) => c.kind))].map((k) => (
                <span key={k} className="kind-row">
                  <span>{kindLabel(k)}</span>
                  <AtlasSelect aria-label={`Forma de ${kindLabel(k)}`} value={looks.kinds?.[k]?.shape || k} onChange={(e) => setLook('kinds', k, { shape: e.target.value })}>
                    {Object.keys(SHAPES).map((x) => <option key={x} value={x}>{SHAPE_NAMES[x]}</option>)}
                  </AtlasSelect>
                  <input type="color" aria-label={`Relleno de ${kindLabel(k)}`} value={looks.kinds?.[k]?.fill || '#120e22'} onChange={(e) => setLook('kinds', k, { fill: e.target.value })} />
                  <input type="color" aria-label={`Borde de ${kindLabel(k)}`} value={looks.kinds?.[k]?.stroke || '#e0b25a'} onChange={(e) => setLook('kinds', k, { stroke: e.target.value })} />
                </span>
              ))}
              {groups.length > 0 && <span className="atlas-eyebrow">Solo una constelación</span>}
              {groups.map((g) => <button key={g.key} type="button" aria-pressed={onlyGroup === g.key} onClick={() => setOnlyGroup(onlyGroup === g.key ? null : g.key)}>✦ {g.label}</button>)}
            </div>
          </details>
        </div>

        {card && (
          <aside className="atlas-canvas-panel" aria-label={`Ficha en foco: ${card.name}`}>
            <button type="button" className="close" aria-label="Cerrar" onClick={() => setSel(null)}>×</button>
            <b>{card.name}</b>
            <small>{kindLabel(card.kind)} · {(MARK[card.origin] || MARK.generated_unconfirmed)[1]}{card.locked ? ' · bloqueada' : ''}</small>
            <div className="row">
              <button type="button" className="atlas-btn is-sm is-primary" onClick={() => onOpen?.(card)}>Abrir la ficha</button>
              <button type="button" className="atlas-btn is-sm" aria-pressed={linking != null} onClick={() => setLinking(linking != null ? null : card.id)}>{linking != null ? 'Toca la otra…' : 'Unir'}</button>
              <button type="button" className="atlas-btn is-sm" aria-pressed={pins.includes(card.id)} onClick={() => togglePin(card.id)}>{pins.includes(card.id) ? 'Soltar ancla' : 'Anclar'}</button>
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'entities', card.id, card.locked ? 'unlock' : 'lock'), card.locked ? 'Desbloqueada.' : 'Bloqueada: ningún análisis la cambiará.')}>{card.locked ? 'Desbloquear' : 'Bloquear'}</button>
            </div>
            <span className="atlas-eyebrow">Aspecto de esta ficha</span>
            <div className="row">
              <AtlasSelect aria-label="Forma de esta ficha" value={lookOf(card).shape || card.kind} onChange={(e) => setLook('cards', card.id, { shape: e.target.value })}>
                {Object.keys(SHAPES).map((x) => <option key={x} value={x}>{SHAPE_NAMES[x]}</option>)}
              </AtlasSelect>
              <input type="color" aria-label="Relleno de esta ficha" value={lookOf(card).fill || '#120e22'} onChange={(e) => setLook('cards', card.id, { fill: e.target.value })} style={{ width: 40 }} />
              <input type="color" aria-label="Borde de esta ficha" value={lookOf(card).stroke || '#e0b25a'} onChange={(e) => setLook('cards', card.id, { stroke: e.target.value })} style={{ width: 40 }} />
              {looks.cards?.[card.id] && <button type="button" className="atlas-btn is-sm" onClick={() => setLook('cards', card.id, null)}>Como su tipo</button>}
              <button type="button" className="atlas-btn is-sm" onClick={() => { hide([...hidden, card.id]); setSel(null) }}>Quitar del lienzo</button>
            </div>
            {(card.note || card.description || card.summary) && <><span className="atlas-eyebrow">Notas</span><p>{card.note || card.description || card.summary}</p></>}
            <span className="atlas-eyebrow">Sus vínculos</span>
            <div className="row">
              {rels.filter((r) => r.sourceId === card.id || r.targetId === card.id).map((r) => (
                <button key={r.id} type="button" className="atlas-btn is-sm" onClick={() => { setSel(null); setEdge(r.id) }}>{r.directed ? (r.sourceId === card.id ? '→ ' : '← ') : ''}{name(r.sourceId === card.id ? r.targetId : r.sourceId)}{tieLabel(r) ? ` · ${tieLabel(r)}` : ''}</button>
              ))}
            </div>
            <span className="atlas-eyebrow">Constelaciones</span>
            <div className="row">
              {groups.map((g) => <button key={g.key} type="button" className="atlas-btn is-sm" aria-pressed={g.members.includes(card.id)} onClick={() => toggleMember(g, card.id)}>✦ {g.label}</button>)}
            </div>
            <form onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const label = form.elements.namedItem('group').value.trim()
              if (!label) return
              form.reset()
              saveGroups([...(cfg.groups || []), { label, type: 'fichas', members: [card.id] }], `Constelación «${label}» creada.`)
            }}>
              <input autoComplete="off" name="group" maxLength={40} placeholder="Nueva constelación y pulsa Intro" aria-label="Nueva constelación" />
            </form>
            {quotes.length > 0 && <span className="atlas-eyebrow">En tu texto</span>}
            {quotes.slice(0, 4).map((q, i) => (
              <blockquote key={i}>«{q.quote}»
                {q.writingId && <Link to={`/estudio/libro/${bookId}/escrito/${q.writingId}?cita=${q.start ?? q.startPos ?? 0}-${q.end ?? q.endPos ?? 0}`}>ir al pasaje</Link>}
              </blockquote>
            ))}
          </aside>
        )}
        {rel && (
          <aside className="atlas-canvas-panel" aria-label="Editar el vínculo">
            <button type="button" className="close" aria-label="Cerrar" onClick={() => setEdge(null)}>×</button>
            <b>{name(rel.sourceId)} {rel.directed ? '→' : '—'} {name(rel.targetId)}</b>
            <AtlasSelect key={`t${rel.id}${tag || rel.type}`} aria-label="Sentido del vínculo" value={tag ? `own:${tag}` : rel.type} onChange={(e) => {
              const v = e.target.value
              const mine = v.startsWith('own:') && own.find((t) => t.key === v.slice(4))
              run(async () => {
                await atlasApi.updateRelation(bookId, rel.id, { type: mine ? mine.base : v })
                await atlasApi.tagRelation(bookId, rel.id, mine ? mine.key : null)
              }, 'Vínculo cambiado: es tuyo.')
            }}>
              {own.map((t) => <option key={t.key} value={`own:${t.key}`}>{t.label}</option>)}
              {values('relation_type').map((t) => <option key={t} value={t}>{BASE_REL[t] || t}</option>)}
            </AtlasSelect>
            <form onSubmit={(e) => {
              e.preventDefault()
              const form = e.currentTarget
              const label = form.elements.namedItem('invent').value.trim()
              if (!label) return
              form.reset()
              run(async () => {
                const same = (t) => t.label.toLowerCase() === label.toLowerCase()
                let type = (cfg.relationTypes || []).find(same)
                if (!type) {
                  const saved = await atlasApi.putConfig(bookId, { relationTypes: [...(cfg.relationTypes || []), { label, base: 'coaparece' }] })
                  type = saved.relationTypes.find(same)
                }
                await atlasApi.updateRelation(bookId, rel.id, { type: type.base })
                await atlasApi.tagRelation(bookId, rel.id, type.key)
              }, `Ahora los une «${label}».`)
            }}>
              <input autoComplete="off" name="invent" maxLength={40} placeholder="…o inventa el tuyo y pulsa Intro" aria-label="Inventar tipo de vínculo" />
            </form>
            <div className="row">
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.updateRelation(bookId, rel.id, { directed: !rel.directed }), 'Flecha cambiada.')}>{rel.directed ? 'Sin flecha' : 'Con flecha'}</button>
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.updateRelation(bookId, rel.id, { sourceId: rel.targetId, targetId: rel.sourceId }), 'Sentido invertido.')}>Invertir</button>
              <button type="button" className="atlas-btn is-sm" onClick={() => run(() => atlasApi.act(bookId, 'relations', rel.id, rel.locked ? 'unlock' : 'lock'), rel.locked ? 'Desbloqueado.' : 'Vínculo bloqueado.')}>{rel.locked ? 'Desbloquear' : 'Bloquear'}</button>
              {rel.origin === 'generated_unconfirmed' && <button type="button" className="atlas-btn is-sm is-primary" onClick={() => run(() => atlasApi.act(bookId, 'relations', rel.id, 'accept'), 'Confirmado.')}>Confirmar</button>}
              <button type="button" className="atlas-btn is-sm" onClick={() => { setEdge(null); run(() => atlasApi.deleteRelation(bookId, rel.id), 'Separados. Puedes deshacerlo en Historial.') }}>Separar</button>
            </div>
          </aside>
        )}
      </div>
      <p className="atlas-hint" role="status" aria-live="polite">{msg || 'Toca una ficha para inspeccionarla y haz doble clic para abrirla. Arrastra del punto dorado a otra para unirlas; usa la rueda para acercarte.'}</p>
    </div>
  )
}
