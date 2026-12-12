// Little painted objects of the clearing: they are the buttons of the scene and the icons of the rail and the dock.
// Drawn in code (SVG); nothing here comes from a photograph.

const wrap = (size, children, label) => (
  <svg viewBox="0 0 96 96" width={size} height={size} role="img" aria-label={label} className="overflow-visible" focusable="false">
    {children}
  </svg>
)

export function Book({ size = 96 }) {
  return wrap(size, <>
    <ellipse cx="48" cy="80" rx="40" ry="7" fill="#3a2410" opacity=".22" />
    <path d="M6 30 48 40 90 30 90 72 48 82 6 72Z" fill="#6b3f1d" />
    <path d="M10 28C26 26 38 30 48 38V78C38 70 26 66 10 68Z" fill="#fbf1d9" stroke="#c9b48a" strokeWidth="1" />
    <path d="M86 28C70 26 58 30 48 38V78C58 70 70 66 86 68Z" fill="#f6e8c6" stroke="#c9b48a" strokeWidth="1" />
    {[36, 44, 52, 60].map((y, i) => <path key={i} d={`M16 ${y - 4 + i * 0}C24 ${y - 6} 32 ${y - 2} 42 ${y + 3}`} stroke="#a58b60" strokeWidth="1" fill="none" opacity=".7" />)}
    {[36, 44, 52].map((y, i) => <path key={i} d={`M54 ${y + 3}C64 ${y - 2} 72 ${y - 6} 80 ${y - 4}`} stroke="#a58b60" strokeWidth="1" fill="none" opacity=".7" />)}
    <path d="M48 38V78" stroke="#8a6a3a" strokeWidth="1.5" />
    <path d="M70 22v30l-5-4-5 4V24Z" fill="#c2452a" />
  </>, 'Libro abierto')
}

export function Envelopes({ size = 96 }) {
  return wrap(size, <>
    <ellipse cx="48" cy="82" rx="38" ry="6" fill="#3a2410" opacity=".2" />
    <g transform="rotate(-8 48 56)"><rect x="14" y="36" width="64" height="42" rx="3" fill="#e6d3a6" stroke="#b79e6b" /><path d="M14 38 46 60 78 38" fill="none" stroke="#b79e6b" /></g>
    <g transform="rotate(5 48 52)"><rect x="18" y="30" width="64" height="42" rx="3" fill="#f6ebd0" stroke="#c9b48a" /><path d="M18 32 50 54 82 32" fill="none" stroke="#c9b48a" /><circle cx="50" cy="54" r="7" fill="#a8301f" /><circle cx="50" cy="54" r="3.4" fill="#c9503a" /></g>
  </>, 'Cartas')
}

export function Candles({ size = 96 }) {
  return wrap(size, <>
    <ellipse cx="48" cy="84" rx="36" ry="6" fill="#3a2410" opacity=".22" />
    <circle cx="48" cy="40" r="34" fill="url(#glow)" />
    <defs><radialGradient id="glow"><stop offset="0" stopColor="#ffd37a" stopOpacity=".55" /><stop offset="1" stopColor="#ffd37a" stopOpacity="0" /></radialGradient></defs>
    {[[26, 50, 30], [44, 34, 46], [62, 44, 36]].map(([x, y, h], i) => (
      <g key={i}>
        <rect x={x} y={y} width="12" height={h} rx="2" fill="#f7ecd2" stroke="#cdb98c" />
        <ellipse className="candle-flame" cx={x + 6} cy={y - 7} rx="3.6" ry="7" fill="#f4a623" />
        <ellipse cx={x + 6} cy={y - 5} rx="1.6" ry="3.6" fill="#fff0b8" />
      </g>
    ))}
  </>, 'Velas')
}

export function Basket({ size = 96 }) {
  return wrap(size, <>
    <ellipse cx="48" cy="84" rx="38" ry="6" fill="#3a2410" opacity=".22" />
    <path d="M22 44C22 14 74 14 74 44" fill="none" stroke="#7a5230" strokeWidth="5" strokeLinecap="round" />
    <rect x="30" y="26" width="30" height="26" rx="2" transform="rotate(-9 45 39)" fill="#e9dcc0" stroke="#5d4228" strokeWidth="3" />
    <rect x="35" y="31" width="20" height="14" transform="rotate(-9 45 39)" fill="#8aa0a8" />
    <path d="M12 46h72l-8 36H20Z" fill="#a97b45" />
    {[56, 64, 72].map((y) => <path key={y} d={`M${15 + (y - 46) * 0.1} ${y}H${81 - (y - 46) * 0.1}`} stroke="#7a5230" strokeWidth="1.4" opacity=".8" />)}
    {[24, 36, 48, 60, 72].map((x) => <path key={x} d={`M${x} 47V81`} stroke="#7a5230" strokeWidth="1" opacity=".5" />)}
  </>, 'Cesta con marcos')
}

export function Blanket({ size = 96 }) {
  return wrap(size, <>
    <ellipse cx="48" cy="82" rx="40" ry="6" fill="#3a2410" opacity=".2" />
    <path d="M8 62 22 38H78L90 62 80 76H16Z" fill="#e2cf9f" stroke="#b79e6b" />
    <path d="M26 66c10-6 14 6 24 0s14-6 22 0" stroke="#2f4a7a" strokeWidth="3" fill="none" />
    <rect x="30" y="30" width="30" height="20" rx="7" fill="#2f4a7a" /><path d="M36 36l5 8 5-8 5 8" stroke="#dfe8f3" strokeWidth="1.6" fill="none" />
  </>, 'El claro')
}

export const OBJECTS = { entrada: Blanket, libro: Book, carta: Envelopes, laboratorio: Candles, archivo: Basket }
