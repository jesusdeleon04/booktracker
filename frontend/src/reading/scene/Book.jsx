/** The open book: binding around the pages, page-block thickness, spine shadow, ribbon.
 *  The adapter mounts into `pagesRef`. */
export default function Book({ pagesRef, spread, kind, scroll, read = 0, marked, onPrev, onNext, labels }) {
  return (
    <div className="rr-book" data-spread={spread} data-kind={kind} data-scroll={scroll} style={{ '--read': read }}>
      <div className="rr-edge rr-edge-l" aria-hidden="true" />
      <div className="rr-edge rr-edge-r" aria-hidden="true" />
      <div className="rr-pages" ref={pagesRef} />
      <div className="rr-spine" aria-hidden="true" />
      <div className="rr-ribbon" data-marked={!!marked} aria-hidden="true" />
      <button type="button" className="rr-turn rr-turn-l" onClick={onPrev} aria-label={labels.prev} tabIndex={-1}>
        <span aria-hidden="true">‹</span>
      </button>
      <button type="button" className="rr-turn rr-turn-r" onClick={onNext} aria-label={labels.next} tabIndex={-1}>
        <span aria-hidden="true">›</span>
      </button>
    </div>
  )
}
