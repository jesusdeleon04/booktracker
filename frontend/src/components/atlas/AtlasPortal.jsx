import { Link } from 'react-router'
import './portal.css'

// The interactive cover: the painted celestial table (public/atlas/carta-celeste.jpg, 928×666) with its eight objects
// as doors to the Atlas. `box` is the object with its plate, `plate` the
// centre of that plate and `thumb` a square [x, y, side] of the object alone, all in image pixels.
export const PORTAL_SIZE = [928, 666]
export const PORTAL_OBJECTS = [
  { key: 'obra', title: 'La obra', hint: 'Resumen', box: [330, 278, 166, 154], plate: [413, 422], thumb: [343, 262, 140] },
  { key: 'relaciones', title: 'Relaciones', to: '/constelacion', box: [292, 28, 140, 172], plate: [362, 188], thumb: [292, 28, 140] },
  { key: 'cronologia', title: 'Cronología', to: '/cronologia', box: [550, 70, 195, 180], plate: [641, 237], thumb: [566, 72, 150] },
  { key: 'simbolos', title: 'Símbolos', to: '/fichas?cat=simbolos', box: [722, 245, 143, 153], plate: [793, 384], thumb: [733, 244, 122] },
  { key: 'notas', title: 'Notas', to: '/fichas?cat=notas', box: [555, 405, 195, 205], plate: [669, 598], thumb: [566, 410, 166] },
  { key: 'lugares', title: 'Lugares', to: '/fichas?cat=lugares', box: [285, 462, 135, 182], plate: [353, 633], thumb: [283, 466, 140] },
  { key: 'personajes', title: 'Personajes', to: '/fichas?cat=personajes', box: [12, 412, 195, 156], plate: [128, 554], thumb: [34, 397, 143] },
  { key: 'temas', title: 'Temas', to: '/fichas?cat=temas', box: [28, 190, 200, 130], plate: [129, 307], thumb: [54, 142, 150] },
]

const pct = (n, of) => `${(n / of) * 100}%`

/** Where the hotspot and its plate sit, plus the crop of the picture that stands for the object on a narrow screen. */
function place({ box: [x, y, w, h], plate: [px, py], thumb: [tx, ty, side] }) {
  const [W, H] = PORTAL_SIZE
  return {
    '--x': pct(x, W), '--y': pct(y, H), '--w': pct(w, W), '--h': pct(h, H),
    '--px': pct(px - x, w), '--py': pct(py - y, h),
    '--tw': pct(W, side), '--tx': pct(tx, W - side), '--ty': pct(ty, H - side),
  }
}

// The new section starts at its top, not where the door was on a long phone screen.
const toTop = () => { document.documentElement.scrollTop = 0 }

/** `labels`: {key: spoken count}; `counts`: {key: number} shown on the plate; `base`: the Atlas route of this book. */
export default function AtlasPortal({ base, counts = {}, labels = {}, onWork }) {
  return (
    <div className="atlas-portal">
      <div className="atlas-portal-stage">
        <img src={`${import.meta.env.BASE_URL}atlas/carta-celeste.jpg`} width={PORTAL_SIZE[0]} height={PORTAL_SIZE[1]} alt="" draggable="false" />
        <nav className="atlas-portal-doors" aria-label="Carta celeste: secciones del Atlas">
          {PORTAL_OBJECTS.map((o) => {
            const n = counts[o.key]
            const inner = (
              <>
                <span className="atlas-door-thumb" aria-hidden="true" />
                <span className="atlas-door-plate">
                  <b>{o.title}</b>
                  {n > 0 && <i>{n}</i>}
                </span>
              </>
            )
            const name = `${o.title}: ${o.hint || labels[o.key]}`
            return o.to ? (
              <Link key={o.key} className={`atlas-door is-${o.key}`} style={place(o)} to={`${base}${o.to}`} aria-label={name} onClick={toTop}>{inner}</Link>
            ) : (
              <button key={o.key} type="button" className={`atlas-door is-${o.key}`} style={place(o)} onClick={onWork} aria-label={name}>{inner}</button>
            )
          })}
        </nav>
      </div>
    </div>
  )
}
