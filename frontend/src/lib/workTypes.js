// The kinds of work a book can be. Choosing one sets the design that suits it (every choice can be changed
// afterwards) and offers the editorial pieces that usually go with it. The id is what `studio_books.kind` keeps;
// any other text written there before stays as it was.

export const WORK_TYPES = {
  novela: {
    label: 'Novela',
    hint: 'Texto justificado con sangría y capítulos numerados.',
    design: { justify: true, indent: true, dropcap: true, numbering: 'arabic', columns: 1 },
    pieces: ['dedication', 'acknowledgements'],
  },
  ensayo: {
    label: 'Ensayo',
    hint: 'Párrafos sin sangría, capítulos numerados y lista de fuentes.',
    design: { justify: true, indent: false, dropcap: false, numbering: 'arabic', columns: 1 },
    pieces: ['preface', 'acknowledgements'],
  },
  poemario: {
    label: 'Poemario',
    hint: 'Un poema por página, versos como los escribes, sin numerar.',
    design: { justify: false, indent: false, dropcap: false, numbering: 'none', columns: 1 },
    pieces: ['dedication', 'epigraph'],
  },
  relatos: {
    label: 'Relatos',
    hint: 'Cada relato abre página, sin número.',
    design: { justify: true, indent: true, dropcap: true, numbering: 'none', columns: 1 },
    pieces: ['dedication', 'about'],
  },
  diario: {
    label: 'Diario',
    hint: 'Cada entrada lleva su fecha bajo el título.',
    design: { justify: false, indent: false, dropcap: false, numbering: 'none', columns: 1 },
    pieces: ['preface'],
  },
  memorias: {
    label: 'Memorias',
    hint: 'Texto justificado y capítulos en números romanos.',
    design: { justify: true, indent: true, dropcap: false, numbering: 'roman', columns: 1 },
    pieces: ['dedication', 'preface', 'acknowledgements'],
  },
}

/** The type of a book from what it has written there ("Novela", "poemario "…), or null. */
export function typeOf(kind) {
  const k = String(kind || '').trim().toLowerCase()
  return Object.hasOwn(WORK_TYPES, k) ? k : null
}
