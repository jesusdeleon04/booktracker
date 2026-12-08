// Why the Atlas of a book could not open (fix of 8 Dec 2026). Three different situations, three messages:
//
//   'missing' — the server has the Atlas and says the book is not this person's (or does not exist): 404
//   'stale'   — the server running is an older version without the Atlas routes (it answers 404 to
//               /api/atlas/vocab too): the app has to be restarted to load the new code
//   'error'   — the network or the server failed (0, 5xx…): try again
import { atlasApi } from './api'

export async function classifyOpenError(err, probe = () => atlasApi.vocab()) {
  if (err?.status === 404) {
    try {
      await probe()
      return 'missing'
    } catch (e) {
      return e?.status === 404 ? 'stale' : 'error'
    }
  }
  return 'error'
}

export const OPEN_MESSAGES = {
  missing: 'Este libro no existe o no es tuyo.',
  stale: 'El servidor que está en marcha es una versión anterior, sin el Atlas. Reinicia la app (Ctrl+C y «npm run dev» en la carpeta del proyecto) y vuelve a abrir esta página.',
  error: 'No se pudo abrir el Atlas: el servidor no respondió como debía.',
}
