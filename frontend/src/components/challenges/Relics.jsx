/**
 * Reliquias del santuario: un objeto físico por reto, dibujado en SVG (bronce,
 * mármol, cuero y fuego). Las degradaciones viven una sola vez en <RelicDefs />.
 * Cualquier reto nuevo recibe la reliquia de su rama si no tiene una propia.
 */

const BY_KEY = {
  prologo: 'stele',
  'siete-noches': 'brazier',
  fogata: 'hearth',
  'un-solo-aliento': 'breath',
  'texto-largo': 'tome',
  'doble-o-nada': 'balance',
  'cafe-de-la-manana': 'cup',
  'tres-reinos': 'amphorae',
  'fuera-de-tu-zona': 'wings',
  'clasico-y-actual': 'twins',
  'despejar-la-niebla': 'lamp',
  'a-ciegas': 'scrolls',
  'voces-de-otra-latitud': 'wings',
  'hallazgo-del-archivo': 'hourglass',
  'cazador-de-motivos': 'torch',
  'giro-o-fisura': 'hourglass',
  'voces-y-silencios': 'twins',
  'mapa-de-lugares': 'stele',
  'eco-entre-mundos': 'balance',
  'frase-que-se-queda': 'quill',
  'forjador-de-citas': 'torch',
  grimorio: 'tome',
  'micro-reflexion': 'quill',
  'nueva-partida': 'hourglass',
  mensajero: 'wings',
  'duelo-amistoso': 'krater',
  'lectura-en-voz-alta': 'scrolls',
}
const BY_BRANCH = { constancia: 'brazier', exploracion: 'wings', mirada: 'torch', cuaderno: 'quill', compartir: 'krater' }

export function relicFor(challenge) {
  return BY_KEY[challenge.key] || BY_BRANCH[challenge.branch] || 'stele'
}

const BRONZE = 'url(#sx-bronze)'
const MARBLE = 'url(#sx-marble)'
const LEATHER = 'url(#sx-leather)'
const PARCH = 'url(#sx-parch)'
const CLAY = 'url(#sx-clay)'
const DARK = '#4a2c14'

export function RelicDefs() {
  const linear = (id, stops, x2 = 1, y2 = 0) => (
    <linearGradient id={id} x1="0" y1="0" x2={x2} y2={y2}>
      {stops.map(([o, c]) => (
        <stop key={o} offset={o} stopColor={c} />
      ))}
    </linearGradient>
  )
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" style={{ position: 'absolute' }}>
      <defs>
        {linear('sx-bronze', [[0, '#5a3618'], [0.28, '#b98246'], [0.46, '#efc98c'], [0.66, '#a26c34'], [1, '#4a2a11']])}
        {linear('sx-marble', [[0, '#cdbfa8'], [0.35, '#f6efe0'], [0.7, '#e3d7c1'], [1, '#b3a48c']])}
        {linear('sx-leather', [[0, '#7a5434'], [0.5, '#a47a50'], [1, '#553620']], 0, 1)}
        {linear('sx-parch', [[0, '#f8ecd0'], [1, '#d3bb8c']], 0, 1)}
        {linear('sx-clay', [[0, '#7c3a1e'], [0.4, '#c9713f'], [1, '#6a2f17']])}
        <radialGradient id="sx-halo">
          <stop offset="0" stopColor="#ffd58a" stopOpacity="0.75" />
          <stop offset="1" stopColor="#ff9a2e" stopOpacity="0" />
        </radialGradient>
      </defs>
    </svg>
  )
}

/** A flame with its halo; `x,y` is the wick. */
function Flame({ x, y, s = 1, delay = 0 }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g className="sx-flame" style={{ animationDelay: `${delay}s` }}>
        <circle cx="0" cy="-8" r="15" fill="url(#sx-halo)" />
        <path d="M0 1C-6-4-4-10 0-19C1-12 7-10 5-4Q4 1 0 1Z" fill="#ffab3d" />
        <path d="M0 0C-3-3-1-7 0-11C1-7 4-5 2-2Q2 0 0 0Z" fill="#fff0b8" />
      </g>
    </g>
  )
}

/** A laurel branch curving up; `flip` mirrors it. */
export function Laurel({ x, y, s = 1, flip = false }) {
  const leaves = [0, 1, 2, 3, 4, 5]
  return (
    <g transform={`translate(${x} ${y}) scale(${flip ? -s : s} ${s})`} className="sx-laurel">
      <path d="M0 0C-20-8-30-32-22-62" fill="none" stroke="currentColor" strokeWidth="2.2" />
      {leaves.map((i) => {
        const t = (i + 0.6) / 6.4
        const px = -60 * t * (1 - t) - 22 * t * t
        const py = -(3 * (1 - t) ** 2 * t * 8 + 3 * (1 - t) * t * t * 32 + t ** 3 * 62)
        return (
          <g key={i} transform={`translate(${px} ${py})`} fill="currentColor">
            <path d="M0 0C-12 0-17-8-17-13C-9-13-1-9 0 0Z" />
            <path d="M0 0C8-4 10-13 8-18C2-14-2-8 0 0Z" opacity="0.8" />
          </g>
        )
      })}
    </g>
  )
}

const RELICS = {
  stele: () => (
    <>
      <path d="M58 118V48Q58 10 100 10T142 48v70z" fill={MARBLE} stroke="#9c8d74" />
      <path d="M65 118V49Q65 18 100 18t35 31v69" fill="none" stroke="#b9a98e" strokeWidth="1.5" />
      <rect x="78" y="42" width="44" height="56" fill={PARCH} />
      {[52, 60, 68, 76, 84].map((y) => (
        <path key={y} d={`M84 ${y}h${y === 84 ? 20 : 32}`} stroke="#8d744f" strokeWidth="1.6" />
      ))}
      <rect x="70" y="36" width="60" height="9" rx="4.5" fill={PARCH} stroke="#a98f62" />
      <rect x="70" y="95" width="60" height="9" rx="4.5" fill={PARCH} stroke="#a98f62" />
      <circle cx="115" cy="88" r="5" fill="#9b4a2c" />
    </>
  ),
  brazier: () => (
    <>
      <path d="M86 118h28l-6-9h-16zM96 109V84h8v25" fill={BRONZE} />
      <path d="M93 112L70 118M107 112l23 6" stroke={BRONZE} strokeWidth="5" />
      <path d="M48 62Q52 90 100 90t52-28z" fill={BRONZE} />
      <path d="M44 60h112v6H44z" fill={BRONZE} />
      <path d="M62 74q38 10 76 0" fill="none" stroke={DARK} strokeWidth="1.5" />
      {[52, 68, 84, 100, 116, 132, 148].map((x, i) => (
        <g key={x}>
          <path d={`M${x - 4} 60l2-6h4l2 6z`} fill={BRONZE} />
          <Flame x={x} y={53} s={i === 3 ? 1.15 : 0.9} delay={i * 0.23} />
        </g>
      ))}
    </>
  ),
  hearth: () => (
    <>
      <path d="M46 42L100 12l54 30z" fill={MARBLE} stroke="#9c8d74" />
      <circle cx="100" cy="31" r="6" fill={BRONZE} />
      <rect x="48" y="42" width="104" height="11" fill={MARBLE} stroke="#9c8d74" />
      <path d="M54 53h20v65H54zM126 53h20v65h-20z" fill={MARBLE} stroke="#9c8d74" />
      <path d="M60 56v60M68 56v60M132 56v60M140 56v60" stroke="#b9a98e" />
      <path d="M74 53h52v65H74z" fill="#2a1209" />
      <path d="M82 114l36-10M82 104l36 10" stroke="#6e4022" strokeWidth="6" strokeLinecap="round" />
      <Flame x={90} y={105} s={1.7} delay={0.3} />
      <Flame x={110} y={106} s={1.5} delay={0.8} />
      <Flame x={100} y={108} s={2.5} />
    </>
  ),
  breath: () => (
    <>
      <circle cx="100" cy="48" r="34" fill={BRONZE} />
      <circle cx="100" cy="48" r="27" fill="none" stroke={DARK} strokeWidth="1.5" />
      <path d="M82 42h24a6 6 0 1 0-6-6M80 50h36a6 6 0 1 1-6 6M86 58h16" fill="none" stroke={DARK} strokeWidth="2.6" strokeLinecap="round" />
      <path d="M100 96Q78 84 48 94v22q30-10 52 2z" fill={PARCH} stroke="#a98f62" />
      <path d="M100 96q22-12 52-2v22q-30-10-52 2z" fill={PARCH} stroke="#a98f62" />
      <path d="M58 100q18-5 33 2M58 107q18-5 33 2M110 102q16-7 32-2M110 109q16-7 32-2" fill="none" stroke="#9a825d" />
    </>
  ),
  tome: () => (
    <>
      <path d="M42 74l24-24h100l-24 24z" fill={LEATHER} />
      <path d="M142 74l24-24v42l-24 26z" fill={PARCH} stroke="#a98f62" />
      <path d="M147 74v38M153 68v38M159 62v36" stroke="#b69d70" />
      <rect x="42" y="74" width="100" height="44" rx="3" fill={LEATHER} />
      <path d="M58 74v44M70 74v44M126 74v44" stroke={BRONZE} strokeWidth="4" />
      <path d="M80 86h36v20H80z" fill="none" stroke="#e2c38a" strokeWidth="1.5" />
      <path d="M98 90l8 6-8 6-8-6z" fill={BRONZE} />
      <path d="M104 62h32" stroke="#e2c38a" strokeOpacity="0.5" />
      <path d="M150 104v16l5-4 5 4v-22z" fill="#8c3322" />
    </>
  ),
  balance: () => (
    <>
      <path d="M78 118h44l-10-8H88z" fill={BRONZE} />
      <rect x="97" y="24" width="6" height="88" fill={BRONZE} />
      <circle cx="100" cy="20" r="6" fill={BRONZE} />
      <path d="M40 36Q70 24 100 32t60 4" fill="none" stroke={BRONZE} strokeWidth="5" />
      {[40, 160].map((x) => (
        <g key={x}>
          <path d={`M${x} 36l-20 48M${x} 36l20 48M${x} 36v48`} stroke="#b98a52" strokeWidth="1" />
          <path d={`M${x - 24} 84h48q-6 12-24 12t-24-12z`} fill={BRONZE} />
        </g>
      ))}
      <path d="M28 76h24v8H28z" fill={LEATHER} />
      <path d="M146 72h28v5h-28z" fill={PARCH} />
      <path d="M148 77h24v7h-24z" fill={LEATHER} />
    </>
  ),
  cup: () => (
    <>
      <path d="M40 118a60 60 0 0 1 120 0z" fill={MARBLE} stroke="#9c8d74" />
      <circle cx="100" cy="104" r="14" fill={BRONZE} />
      {[-70, -46, -23, 0, 23, 46, 70].map((a) => (
        <path key={a} d="M100 84V66" stroke="#b98a52" strokeWidth="3" strokeLinecap="round" transform={`rotate(${a} 100 104)`} />
      ))}
      <ellipse cx="72" cy="116" rx="30" ry="4" fill={CLAY} />
      <path d="M52 86h40q0 26-20 28T52 86z" fill={CLAY} />
      <path d="M52 90q-14 0-10 9t16 9" fill="none" stroke={CLAY} strokeWidth="5" />
      <ellipse cx="72" cy="86" rx="20" ry="4" fill="#3a1c0d" />
      <g className="sx-steam" fill="none" stroke="#f3e7d3" strokeWidth="2" strokeLinecap="round">
        <path d="M66 76q-8-10 0-19t0-19" />
        <path d="M80 76q8-10 0-18t2-16" />
      </g>
    </>
  ),
  hourglass: () => (
    <>
      <rect x="64" y="108" width="72" height="10" rx="3" fill={BRONZE} />
      <rect x="64" y="20" width="72" height="10" rx="3" fill={BRONZE} />
      <path d="M70 30h6v78h-6zM124 30h6v78h-6z" fill={BRONZE} />
      <path d="M82 30h36q0 22-15 39 15 17 15 39H82q0-22 15-39-15-17-15-39z" fill="#f3e7d3" fillOpacity="0.22" stroke="#f3e7d3" strokeOpacity="0.55" />
      <path d="M88 48h24q-4 12-12 19-8-7-12-19zM84 108q4-18 16-22 12 4 16 22z" fill="#d9ab62" />
      <path d="M100 68v20" stroke="#d9ab62" strokeWidth="1.5" />
    </>
  ),
  torch: () => (
    <>
      <path d="M90 62h20l-6 50h-8z" fill={BRONZE} />
      <path d="M82 52h36l-6 14H88z" fill={BRONZE} />
      <path d="M93 80h14M94 92h12" stroke={DARK} strokeWidth="2" />
      <path d="M78 118h44l-12-8H90z" fill={MARBLE} />
      <Flame x={92} y={52} s={1.5} delay={0.4} />
      <Flame x={109} y={52} s={1.4} delay={0.9} />
      <Flame x={100} y={53} s={2.4} />
    </>
  ),
  scrolls: () => (
    <>
      {[[46, 94, 108], [66, 70, 72], [80, 48, 46]].map(([x, y, w]) => (
        <g key={y}>
          <rect x={x} y={y} width={w} height="22" rx="4" fill={PARCH} stroke="#a98f62" />
          <ellipse cx={x} cy={y + 11} rx="6" ry="11" fill="#cbb07d" stroke="#8d744f" />
          <circle cx={x} cy={y + 11} r="3" fill={BRONZE} />
          <path d={`M${x + w / 2 - 4} ${y}h8v22h-8z`} fill="#8c3322" />
        </g>
      ))}
    </>
  ),
  wings: () => (
    <>
      <path d="M80 118h40l-8-10H92zM97 108V72h6v36" fill={BRONZE} />
      {[1, -1].map((dir) => (
        <g key={dir} transform={`translate(100 0) scale(${dir} 1)`} fill={BRONZE} stroke={DARK} strokeWidth="0.8">
          <path d="M4 72C16 40 44 18 74 16C70 30 58 34 50 36C62 36 68 34 70 38C62 50 50 50 42 50C52 54 58 52 60 56C50 66 40 62 34 62C40 68 44 68 46 70C34 80 18 76 4 72Z" />
        </g>
      ))}
      <circle cx="100" cy="68" r="13" fill={BRONZE} />
      <path d="M94 68h12M100 62v12" stroke={DARK} strokeWidth="2" />
    </>
  ),
  quill: () => (
    <>
      <path d="M62 118h44l-4-30H66z" fill={CLAY} />
      <ellipse cx="84" cy="88" rx="18" ry="5" fill="#2b140a" />
      <path d="M86 88C94 50 122 18 158 12C150 46 128 70 96 80Z" fill={PARCH} stroke="#a98f62" />
      <path d="M84 92C102 62 128 36 154 16" fill="none" stroke="#7d6441" strokeWidth="2" />
      <path d="M112 112h42v6h-42z" fill={PARCH} />
    </>
  ),
  krater: () => (
    <>
      <path d="M78 118h44l-10-9H88zM96 92h8v18h-8z" fill={BRONZE} />
      <path d="M62 34h76q0 56-38 60T62 34z" fill={BRONZE} />
      <path d="M58 28h84v8H58z" fill={BRONZE} />
      <path d="M62 40q-24 0-18 18t30 18M138 40q24 0 18 18t-30 18" fill="none" stroke={BRONZE} strokeWidth="5" />
      <path d="M72 52h56M76 60h48" stroke={DARK} strokeWidth="1.5" strokeDasharray="5 3" />
    </>
  ),
  twins: () => (
    <>
      {[64, 136].map((x, i) => (
        <g key={x} transform={`translate(${x} 0) scale(${i ? -1 : 1} 1)`}>
          <path d="M-22 118h44v-12h-44z" fill={MARBLE} stroke="#9c8d74" />
          <path d="M-17 106q0-26 12-30v-6q-10-6-9-20Q-12 34 2 34t15 14l4 11-5 2-1 10q-4 5-11 2v5q13 5 13 28z" fill={BRONZE} />
          <path d="M-13 47q6-14 24-9" fill="none" stroke={DARK} strokeWidth="2" />
        </g>
      ))}
    </>
  ),
  amphorae: () => (
    <>
      {[[52, 0.78], [148, 0.78], [100, 1]].map(([x, s]) => (
        <g key={x} transform={`translate(${x} 118) scale(${s})`}>
          <path d="M-9 0h18l-3-10q24-20 17-44-5-13-17-16v-14h5v-7h-22v7h5v14q-12 3-17 16-7 24 17 44z" fill={CLAY} />
          <path d="M-7-78q-20 0-15 24M7-78q20 0 15 24" fill="none" stroke={CLAY} strokeWidth="4" />
          <path d="M-20-44h40M-17-34h34" stroke="#f0c58a" strokeWidth="2" strokeDasharray="4 3" />
        </g>
      ))}
    </>
  ),
  lamp: () => (
    <>
      <path d="M70 118h60l-14-10H84zM94 96h12v14H94z" fill={BRONZE} />
      <path d="M54 82q46-18 80-2l30-12-10 16q-10 16-50 16T54 82z" fill={BRONZE} />
      <path d="M54 82q-22-8-12-22t28 8" fill="none" stroke={BRONZE} strokeWidth="5" />
      <ellipse cx="98" cy="76" rx="14" ry="4" fill={DARK} />
      <Flame x={160} y={68} s={1.9} />
    </>
  ),
}

export default function Relic({ name }) {
  const Draw = RELICS[name] || RELICS.stele
  return (
    <svg className="sx-relic-art" viewBox="0 0 200 122" data-relic={name} aria-hidden="true" focusable="false">
      <Draw />
    </svg>
  )
}
