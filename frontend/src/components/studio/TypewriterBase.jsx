// Decoration only: the carriage, platen, knobs, ribbon spools and type bars of a typewriter that the
// «Continúa donde lo dejaste» sheet comes out of. Drawn with CSS and an inline SVG
// (no images); hidden from assistive technology and from the pointer.

// The fan of type bars: from the hub at (400, -4) down to the rim of the basket.
const BARS = Array.from({ length: 33 }, (_, i) => {
  const a = ((12 + i * 4.875) * Math.PI) / 180
  const at = (rx, ry) => [400 - Math.cos(a) * rx, -4 + Math.sin(a) * ry]
  return { from: at(46, 30), to: at(150, 108) }
})

export default function TypewriterBase() {
  return (
    <div className="tw-machine" aria-hidden="true">
      <div className="tw-carriage">
        <svg className="tw-lever" viewBox="0 0 44 46" focusable="false">
          <path d="M40 44 C 34 30, 20 18, 6 12" fill="none" stroke="url(#twChrome)" strokeWidth="4" strokeLinecap="round" />
          <circle cx="6" cy="11" r="5.5" fill="url(#twChrome)" />
        </svg>
        <div className="tw-bail">
          <span className="tw-bail-roller" style={{ left: '20%' }} />
          <span className="tw-bail-roller" style={{ right: '20%' }} />
        </div>
        <span className="tw-knob tw-knob-l" />
        <div className="tw-platen">
          <span className="tw-guide" />
        </div>
        <span className="tw-knob tw-knob-r" />
      </div>
      <div className="tw-body">
        <svg viewBox="0 0 800 140" preserveAspectRatio="xMidYMin meet" focusable="false">
          <defs>
            <linearGradient id="twChrome" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#f4ede0" />
              <stop offset="0.45" stopColor="#a49a8c" />
              <stop offset="0.55" stopColor="#6d665d" />
              <stop offset="1" stopColor="#d8d0c2" />
            </linearGradient>
            <linearGradient id="twHousing" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#3a2e25" />
              <stop offset="0.18" stopColor="#1f1813" />
              <stop offset="1" stopColor="#0d0907" />
            </linearGradient>
            <radialGradient id="twSpool" cx="0.4" cy="0.3" r="0.8">
              <stop offset="0" stopColor="#5a5049" />
              <stop offset="1" stopColor="#14100d" />
            </radialGradient>
          </defs>
          <path d="M34 0 H766 Q786 0 790 18 L800 140 H0 L10 18 Q14 0 34 0 Z" fill="url(#twHousing)" />
          <path d="M34 0.75 H766" stroke="rgba(255,236,205,0.22)" strokeWidth="1.5" />
          {/* type basket */}
          <path d="M228 -4 A172 128 0 0 0 572 -4 Z" fill="#080504" stroke="url(#twChrome)" strokeWidth="5" />
          {BARS.map(({ from, to }) => (
            <g key={to[0]}>
              <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} stroke="url(#twChrome)" strokeWidth="2.4" />
              <circle cx={to[0]} cy={to[1]} r="3" fill="#d8d0c2" />
            </g>
          ))}
          <path d="M354 -4 A46 30 0 0 0 446 -4 Z" fill="url(#twChrome)" />
          {/* ribbon, from each spool to the printing point */}
          <path d="M196 30 L372 10 M604 30 L428 10" stroke="var(--ribbon)" strokeWidth="7" fill="none" />
          {/* ribbon spools */}
          {[196, 604].map((x) => (
            <g key={x}>
              <path d={`M${x - 68} 40 V66 A68 26 0 0 0 ${x + 68} 66 V40 Z`} fill="#0b0807" />
              <ellipse cx={x} cy="40" rx="68" ry="26" fill="url(#twSpool)" stroke="url(#twChrome)" strokeWidth="3" />
              <ellipse cx={x} cy="40" rx="44" ry="16" fill="none" stroke="rgba(255,236,205,0.16)" strokeWidth="2" />
              <ellipse cx={x} cy="40" rx="11" ry="5" fill="url(#twChrome)" />
            </g>
          ))}
        </svg>
      </div>
    </div>
  )
}
