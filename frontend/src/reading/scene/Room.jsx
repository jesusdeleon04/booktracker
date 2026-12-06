import { useMemo } from 'react'

/** Banker's lamp: green glass shade over a brass neck, drawn in SVG. */
function Lamp() {
  return (
    <svg className="rr-lamp" viewBox="0 0 120 150" aria-hidden="true">
      <defs>
        <linearGradient id="rr-shade" x1="0" x2="1">
          <stop offset="0" stopColor="#0f3b27" />
          <stop offset=".45" stopColor="#2f8a5b" />
          <stop offset="1" stopColor="#0c2f1f" />
        </linearGradient>
        <linearGradient id="rr-brass" x1="0" x2="1">
          <stop offset="0" stopColor="#7d5a22" />
          <stop offset=".5" stopColor="#e6c46f" />
          <stop offset="1" stopColor="#7d5a22" />
        </linearGradient>
      </defs>
      <ellipse cx="60" cy="38" rx="52" ry="9" fill="#ffe3a8" opacity=".85" />
      <path d="M8 38 Q10 6 60 6 Q110 6 112 38 Z" fill="url(#rr-shade)" stroke="#06190f" strokeWidth="1.5" />
      <path d="M22 34 Q30 14 60 12" fill="none" stroke="#9be0b6" strokeOpacity=".35" strokeWidth="3" strokeLinecap="round" />
      <rect x="55" y="38" width="10" height="70" fill="url(#rr-brass)" />
      <ellipse cx="60" cy="112" rx="32" ry="8" fill="url(#rr-brass)" />
      <ellipse cx="60" cy="108" rx="18" ry="4" fill="#f3dc9a" opacity=".5" />
    </svg>
  )
}

/** A handful of motes drifting in the beam (deterministic, so React never re-rolls them). */
function Dust() {
  const motes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const r = (n) => ((Math.sin((i + 1) * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1
        return {
          '--x': `${8 + r(1) * 84}%`,
          '--y': `${6 + r(2) * 80}%`,
          '--s': `${2 + r(3) * 2.4}px`,
          '--d': `${14 + r(4) * 14}s`,
          '--delay': `${-r(5) * 20}s`,
          '--dx': `${(r(6) - 0.5) * 60}px`,
          '--dy': `${-20 - r(7) * 50}px`,
          '--o': `${0.18 + r(8) * 0.3}`,
        }
      }),
    [],
  )
  return (
    <div className="rr-dust" aria-hidden="true">
      {motes.map((m, i) => (
        <i key={i} style={m} />
      ))}
    </div>
  )
}

/** The room itself: shelves, table, lamp, light. Purely decorative. */
export default function Room({ lamp = true, dust = true }) {
  return (
    <div className="rr-scene" aria-hidden="true">
      <div className="rr-shelves rr-shelves-l" />
      <div className="rr-shelves rr-shelves-r" />
      <div className="rr-window" />
      <div className="rr-table" />
      {lamp && (
        <>
          <div className="rr-cone" />
          <Lamp />
          {dust && <Dust />}
        </>
      )}
      <div className="rr-vignette" />
    </div>
  )
}
