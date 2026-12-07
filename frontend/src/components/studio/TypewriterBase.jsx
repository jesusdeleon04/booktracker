// Decoration only: the carriage, platen, knobs and keys of a typewriter that the
// «Continúa donde lo dejaste» sheet comes out of. Drawn with CSS and an inline SVG
// (no images); hidden from assistive technology and from the pointer.

const ROWS = [
  { y: 40, dx: 0, keys: 'QWERTYUIOP' },
  { y: 74, dx: 17, keys: 'ASDFGHJKLÑ' },
  { y: 108, dx: 34, keys: 'ZXCVBNM,.-' },
]
const GAP = 52 // centre-to-centre distance between keys, in SVG units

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
            <radialGradient id="twKeyFace" cx="0.4" cy="0.35" r="0.75">
              <stop offset="0" stopColor="#fbf4e6" />
              <stop offset="1" stopColor="#d9c9a8" />
            </radialGradient>
          </defs>
          {/* housing, with the type-bar cover right under the platen */}
          <path d="M34 0 H766 Q786 0 790 18 L800 140 H0 L10 18 Q14 0 34 0 Z" fill="url(#twHousing)" />
          <path d="M34 0.75 H766" stroke="rgba(255,236,205,0.22)" strokeWidth="1.5" />
          <rect x="250" y="7" width="300" height="9" rx="4.5" fill="url(#twChrome)" opacity="0.75" />
          {ROWS.map((row) => {
            const start = 400 - ((row.keys.length - 1) * GAP) / 2 + row.dx - 17
            return row.keys.split('').map((k, i) => {
              const cx = start + i * GAP
              return (
                <g key={row.y + k}>
                  <ellipse cx={cx} cy={row.y + 5} rx="15" ry="6" fill="rgba(0,0,0,0.55)" />
                  <circle cx={cx} cy={row.y} r="15" fill="url(#twChrome)" />
                  <circle cx={cx} cy={row.y} r="12" fill="url(#twKeyFace)" />
                  <text x={cx} y={row.y + 4.5} textAnchor="middle" className="tw-key-label">
                    {k}
                  </text>
                </g>
              )
            })
          })}
          <rect x="228" y="126" width="344" height="10" rx="5" fill="url(#twChrome)" />
        </svg>
      </div>
    </div>
  )
}
