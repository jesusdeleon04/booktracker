import { useMemo } from 'react'

function rng(seed) {
  let s = seed
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296
    return s / 4294967296
  }
}

/** The golden hour: sky, haze, sea, hills, olive trees and a meadow of poppies. Painted in code; moves only a little. */
export default function Meadow({ veiled }) {
  const poppies = useMemo(() => {
    const r = rng(7)
    return Array.from({ length: 170 }, () => {
      const t = r() ** 1.6
      return { x: r() * 1600, y: 600 + t * 300, s: 1.6 + t * 5.5, o: 0.55 + r() * 0.4 }
    })
  }, [])
  const grass = useMemo(() => {
    const r = rng(21)
    return Array.from({ length: 90 }, () => ({ x: r() * 1600, y: 590 + r() * 310, h: 8 + r() * 22 }))
  }, [])
  return (
    <div className={`pareja-sky${veiled ? ' is-veiled' : ''}`} aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" focusable="false">
        <defs>
          <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#f7c27c" /><stop offset=".38" stopColor="#f2a583" /><stop offset=".62" stopColor="#e9bba4" /><stop offset="1" stopColor="#f3dcb8" />
          </linearGradient>
          <radialGradient id="sun" cx=".16" cy=".3" r=".6"><stop offset="0" stopColor="#fff0b8" stopOpacity=".95" /><stop offset=".35" stopColor="#ffd88a" stopOpacity=".45" /><stop offset="1" stopColor="#ffd88a" stopOpacity="0" /></radialGradient>
          <linearGradient id="field" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9aa061" /><stop offset=".5" stopColor="#6f7f3d" /><stop offset="1" stopColor="#4a5a2a" /></linearGradient>
          <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f1c9a6" /><stop offset="1" stopColor="#e6b79b" /></linearGradient>
          <filter id="soft"><feGaussianBlur stdDeviation="14" /></filter>
        </defs>
        <rect width="1600" height="900" fill="url(#sky)" />
        <rect width="1600" height="900" fill="url(#sun)" />
        <g className="drift" filter="url(#soft)" opacity=".5">
          <ellipse cx="520" cy="190" rx="260" ry="26" fill="#fde2b4" /><ellipse cx="1180" cy="120" rx="320" ry="22" fill="#f9cfa6" /><ellipse cx="880" cy="290" rx="220" ry="16" fill="#fbd9b3" />
        </g>
        <rect y="440" width="1600" height="110" fill="url(#sea)" />
        <path d="M0 440C120 425 220 436 330 430 460 424 540 438 640 440H0Z" fill="#c9a3a0" opacity=".55" />
        <path d="M0 520C200 470 420 500 640 484S1080 470 1300 500 1500 490 1600 480V640H0Z" fill="#a9a56b" opacity=".75" />
        <rect y="440" width="1600" height="60" fill="#f6dcc0" opacity=".35" filter="url(#soft)" />
        {/* olive trees */}
        <g fill="#5d6a42">
          <path d="M250 600c4-60 2-120-6-160l14-2c8 40 10 100 6 162Z" fill="#4b3a28" />
          {[[200, 430, 90, 48], [290, 410, 80, 44], [250, 380, 70, 38], [330, 450, 60, 34]].map(([x, y, rx, ry], i) => <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} opacity=".9" />)}
          <path d="M1280 640c10-120 4-260-20-380l36-6c24 120 36 270 20 392Z" fill="#43342a" />
          {[[1180, 240, 190, 90], [1360, 210, 200, 96], [1290, 130, 170, 80], [1470, 300, 150, 76], [1140, 340, 140, 66]].map(([x, y, rx, ry], i) => <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill={i % 2 ? '#586645' : '#657349'} opacity=".95" />)}
        </g>
        <path d="M0 600C200 570 380 590 600 580S1100 560 1300 585 1500 580 1600 570V900H0Z" fill="url(#field)" />
        {grass.map((g, i) => <path key={i} d={`M${g.x} ${g.y}q2-${g.h / 2} 6-${g.h}`} stroke="#c8c986" strokeWidth="1.3" fill="none" opacity=".55" />)}
        {poppies.map((p, i) => (
          <g key={i} opacity={p.o}>
            <circle cx={p.x} cy={p.y} r={p.s} fill="#c7402d" />
            <circle cx={p.x} cy={p.y} r={p.s * 0.32} fill="#3a1a14" />
          </g>
        ))}
      </svg>
      <div className="pareja-veil" />
      <div className="pareja-glowline" />
    </div>
  )
}
