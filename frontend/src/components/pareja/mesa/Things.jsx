// Los objetos de la mesa, pintados en código. La luz les llega por las variables --ux/--uy (de dónde viene) que pone Mesa:
// el brillo del lacre, del latón y del cristal se desplaza con ellas.

export function LetterArt() {
  return (
    <svg viewBox="0 0 200 140" aria-hidden="true">
      <defs>
        <linearGradient id="m-paper" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f8f0dd" /><stop offset="1" stopColor="#cdbd97" /></linearGradient>
        <radialGradient id="m-wax" cx=".38" cy=".32" r=".75"><stop offset="0" stopColor="#d4513b" /><stop offset=".55" stopColor="#8e1f17" /><stop offset="1" stopColor="#4a0b08" /></radialGradient>
      </defs>
      <path d="M6 24h188v108H6z" fill="#a8956d" />
      <path d="M4 20h188v108H4z" fill="url(#m-paper)" />
      <path d="M4 20 98 82 192 20" fill="#fbf5e6" stroke="#b9a67c" strokeWidth="1" />
      <path d="M4 128 72 66M192 128 124 66" stroke="#c4b18a" strokeWidth="1" fill="none" />
      <path d="M96 84c-6 18-4 34-14 48M100 84c8 16 6 32 18 46" stroke="#6d1c17" strokeWidth="6" fill="none" opacity=".85" />
      <path d="M98 58c9-3 15 4 22 8 4 6 1 13 4 20-4 7-12 5-17 11-8 1-13-4-21-3-4-6-12-8-12-17-3-8 4-12 7-18 6-3 11 1 17-1z" fill="url(#m-wax)" />
      <circle cx="99" cy="80" r="13" fill="none" stroke="#f08a70" strokeOpacity=".35" strokeWidth="1.6" />
      <path d="M99 88c-9-6-11-10-8-13s7-1 8 2c1-3 5-5 8-2s1 7-8 13z" fill="#5a100c" />
      <ellipse className="glint" cx="92" cy="71" rx="7" ry="4" fill="#ffd9c4" opacity=".55" />
    </svg>
  )
}

export function BookArt() {
  return (
    <span className="tome">
      <span className="tome-back" />
      <span className="tome-pages"><span className="tome-edge" /></span>
      <span className="tome-cover">
        <svg viewBox="0 0 200 250" aria-hidden="true">
          <defs>
            <linearGradient id="m-leather" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#31386e" /><stop offset=".5" stopColor="#1c2150" /><stop offset="1" stopColor="#0f1233" /></linearGradient>
            <linearGradient id="m-gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#fbe7ad" /><stop offset=".5" stopColor="#c9993f" /><stop offset="1" stopColor="#8a6524" /></linearGradient>
          </defs>
          <rect width="200" height="250" rx="7" fill="url(#m-leather)" />
          <path d="M18 0v250" stroke="#000" strokeOpacity=".35" strokeWidth="3" />
          <rect x="30" y="14" width="156" height="222" rx="3" fill="none" stroke="url(#m-gold)" strokeWidth="2.4" />
          <rect x="37" y="21" width="142" height="208" rx="2" fill="none" stroke="url(#m-gold)" strokeWidth=".8" />
          {[[30, 14, 0], [186, 14, 90], [186, 236, 180], [30, 236, 270]].map(([x, y, r]) => (
            <path key={r} d="M0 0h30C18 6 6 18 0 30z" fill="url(#m-gold)" transform={`translate(${x} ${y}) rotate(${r})`} />
          ))}
          <circle cx="108" cy="116" r="34" fill="none" stroke="url(#m-gold)" strokeWidth="1.2" />
          <path d="M108 86l4 24 22 6-22 6-4 24-4-24-22-6 22-6z" fill="url(#m-gold)" />
          <path d="M84 96l2.5 2.5M134 142l2 2M136 94l-2 3M80 140l3-2" stroke="#fbe7ad" strokeWidth="2.5" strokeLinecap="round" />
          <text x="108" y="188" textAnchor="middle" fill="url(#m-gold)" style={{ font: '600 19px "Cormorant Garamond", Georgia, serif', letterSpacing: '1px' }}>Nuestro Libro</text>
          <rect className="glint" x="30" y="-40" width="34" height="330" fill="#fff" opacity=".07" transform="rotate(14 100 125)" />
        </svg>
      </span>
      <span className="tome-ribbon" />
    </span>
  )
}

export function BundleArt() {
  return (
    <svg viewBox="0 0 160 120" aria-hidden="true">
      {[[0, '#bfae86', -6], [1, '#d9caa4', 3], [2, '#c9b890', -2], [3, '#eee2c4', 2]].map(([i, c, r]) => (
        <g key={i} transform={`rotate(${r} 80 60) translate(0 ${-i * 9})`}>
          <path d="M20 66h120v26H20z" fill={c} /><path d="M20 66 34 52h120l-14 14z" fill="#f4ead2" /><path d="M140 66l14-14v26l-14 14z" fill="#a8956d" />
        </g>
      ))}
      <path d="M72 39l14-14h10L82 39v52H72z" fill="#4f6a52" />
      <path d="M22 50h122l-8 8H14z" fill="#5d7b60" opacity=".95" />
      <path d="M82 40c-14-20-34-12-24-2 6 5 18 4 24 2zm4 0c10-22 34-18 26-6-5 7-18 7-26 6z" fill="none" stroke="#6f9073" strokeWidth="4" />
    </svg>
  )
}

export function MusicBoxArt() {
  return (
    <svg viewBox="0 0 160 130" aria-hidden="true">
      <defs>
        <linearGradient id="m-wood" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8a5230" /><stop offset="1" stopColor="#3f2113" /></linearGradient>
        <linearGradient id="m-brass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f6dc97" /><stop offset="1" stopColor="#8c6826" /></linearGradient>
      </defs>
      <path d="M18 46 36 12h106l-14 34z" fill="#6b3b22" /><path d="M30 42 43 18h88l-10 24z" fill="#3a1f3e" />
      <circle cx="84" cy="30" r="7" fill="url(#m-brass)" /><path d="M84 30v-14" stroke="url(#m-brass)" strokeWidth="2" /><path d="M84 16c5 1 9 4 8 9" stroke="url(#m-brass)" strokeWidth="2" fill="none" />
      <path d="M18 46h110v64H18z" fill="url(#m-wood)" /><path d="M128 46l14-34v62l-14 36z" fill="#2c160c" />
      <path d="M26 56h94v44H26z" fill="none" stroke="url(#m-brass)" strokeWidth="1.6" />
      <circle cx="73" cy="78" r="8" fill="url(#m-brass)" /><path d="M73 76v7" stroke="#2c160c" strokeWidth="3" />
      <path d="M32 110v8h8v-8zm74 0v8h8v-8z" fill="url(#m-brass)" />
      <ellipse className="glint" cx="68" cy="73" rx="3.5" ry="2.5" fill="#fff" opacity=".8" />
    </svg>
  )
}

export function FrameArt() {
  return (
    <svg viewBox="0 0 120 150" aria-hidden="true">
      <path d="M70 40 112 142h-12L66 60z" fill="#24140b" />
      <rect x="8" y="6" width="92" height="132" rx="4" fill="#7a5222" />
      <rect x="12" y="10" width="84" height="124" rx="2" fill="none" stroke="#e8c56a" strokeWidth="3" />
      <rect x="20" y="18" width="68" height="108" fill="#232a5c" />
      <path d="M20 84c18-12 34 6 68-10v52H20z" fill="#2f4a3a" /><path d="M20 102c22-10 42 8 68-4v28H20z" fill="#1f3228" />
      <circle cx="66" cy="42" r="9" fill="#f3ead6" /><circle cx="62" cy="40" r="8" fill="#232a5c" />
      <path d="M34 34h.1M48 52h.1M78 62h.1M30 64h.1M52 28h.1" stroke="#f3ead6" strokeWidth="2.4" strokeLinecap="round" />
      <path className="glint" d="M20 18h26L20 72z" fill="#fff" opacity=".12" />
    </svg>
  )
}

export function CodeEnvelopeArt() {
  return (
    <svg viewBox="0 0 160 110" aria-hidden="true">
      <path d="M8 16h144v88H8z" fill="#54456f" /><path d="M6 12h144v88H6z" fill="#8d7bb0" />
      <path d="M6 12 78 62l72-50" fill="#a793c8" /><path d="M6 100 58 50M150 100 98 50" stroke="#6f5d93" fill="none" />
      <rect x="54" y="54" width="48" height="26" rx="5" fill="#2a2148" />
      {[0, 1, 2, 3].map((i) => <circle key={i} cx={63 + i * 10} cy="67" r="3.4" fill="#e8c56a" opacity={i < 3 ? 0.95 : 0.3} />)}
      <path d="M70 54v-6c0-11 16-11 16 0v6" stroke="#c9993f" strokeWidth="3" fill="none" />
    </svg>
  )
}

export function LampArt() {
  return (
    <svg viewBox="0 0 160 240" aria-hidden="true">
      <defs>
        <linearGradient id="m-shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1f3a2e" /><stop offset="1" stopColor="#3f6b52" /></linearGradient>
        <linearGradient id="m-lbrass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#7a5a20" /><stop offset=".45" stopColor="#f6dc97" /><stop offset="1" stopColor="#8c6826" /></linearGradient>
      </defs>
      <ellipse cx="92" cy="226" rx="46" ry="10" fill="url(#m-lbrass)" /><rect x="88" y="120" width="8" height="104" fill="url(#m-lbrass)" />
      <path d="M92 124C96 80 86 62 66 56" stroke="url(#m-lbrass)" strokeWidth="7" fill="none" />
      <path d="M16 84C22 40 46 24 68 26s42 26 40 72z" fill="url(#m-shade)" />
      <ellipse cx="62" cy="91" rx="47" ry="12" transform="rotate(8 62 91)" fill="#ffe9ad" />
      <circle cx="70" cy="27" r="6" fill="url(#m-lbrass)" />
      <path d="M32 74c4-22 14-34 28-40" stroke="#fff" strokeOpacity=".22" strokeWidth="5" fill="none" />
    </svg>
  )
}
