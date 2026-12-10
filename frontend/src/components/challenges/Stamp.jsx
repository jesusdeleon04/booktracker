import { useId } from 'react'

/**
 * Sello tipográfico: un doble aro con el nombre del reto en el borde y el número
 * de veces que se selló al centro. Solo SVG y texto; sin iconos ni confeti.
 */
export default function Stamp({ title, cycles = 1, size = 92, label = 'Sello' }) {
  const id = useId().replace(/:/g, '')
  const text = `${title.toUpperCase()} · ${label.toUpperCase()} · `
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      role="img"
      aria-label={`${label}: ${title}${cycles > 1 ? ` ×${cycles}` : ''}`}
      className="shrink-0 -rotate-6 text-accent"
    >
      <defs>
        <path id={`ring-${id}`} d="M50 50 m-35 0 a35 35 0 1 1 70 0 a35 35 0 1 1 -70 0" />
      </defs>
      <circle cx="50" cy="50" r="46" fill="none" stroke="currentColor" strokeWidth="1.6" opacity="0.85" />
      <circle cx="50" cy="50" r="27" fill="none" stroke="currentColor" strokeWidth="0.8" opacity="0.7" strokeDasharray="1.5 2.5" />
      <text fontSize="7.4" letterSpacing="1.6" fill="currentColor" style={{ fontFamily: 'var(--font-mono)' }}>
        <textPath href={`#ring-${id}`} startOffset="0" textLength="215" lengthAdjust="spacing">
          {text}
        </textPath>
      </text>
      {cycles > 1 ? (
        <text x="50" y="58" textAnchor="middle" fontSize="22" fill="currentColor" style={{ fontFamily: 'var(--font-serif)' }}>
          ×{cycles}
        </text>
      ) : (
        <path d="M39 51 l8 8 l15 -17" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  )
}
