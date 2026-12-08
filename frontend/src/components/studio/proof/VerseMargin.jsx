import { useLayoutEffect, useMemo, useState } from 'react'
import { scanLine } from '../../../lib/metrics'

/**
 * The syllable count of each verse at the right margin of the sheet, as a layer apart over the textarea
 * (the same calco ProofMarks uses: same letters, transparent, so every line wraps where the sheet wraps).
 * It never touches the text. Off by default; Ctrl+Mayús+M turns it on.
 */
export default function VerseMargin({ textRef, text }) {
  const [box, setBox] = useState(null)
  useLayoutEffect(() => {
    const el = textRef.current
    if (!el) return
    const measure = () => {
      const cs = getComputedStyle(el)
      const style = {}
      for (const p of ['boxSizing', 'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'letterSpacing', 'lineHeight', 'textTransform', 'wordSpacing', 'tabSize', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft', 'textAlign', 'textIndent']) style[p] = cs[p]
      setBox({ ...style, left: el.offsetLeft, top: el.offsetTop, width: el.offsetWidth, height: el.offsetHeight })
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [textRef, text])
  const lines = useMemo(() => String(text || '').split('\n').map((l) => ({ l, s: scanLine(l) })), [text])
  if (!box) return null
  return (
    <div className="proof-layer verse-margin" aria-hidden="true" style={box}>
      {lines.map(({ l, s }, i) => (
        <div key={i} className="verse-margin-line">
          {l || '​'}
          {s && <span className="verse-margin-count">{s.count}</span>}
        </div>
      ))}
    </div>
  )
}
