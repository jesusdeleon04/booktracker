// Writes backend/assets/editions.json from the editions the reading room already uses, so the
// server (EPUB generator) and the browser share one source of truth.
//   node scripts/export-editions.mjs          write the file
//   node scripts/export-editions.mjs --check  exit 1 when it is out of date
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { EDITIONS, DEFAULT_EDITION } from '../src/reading/editions/index.js'

const out = fileURLToPath(new URL('../../backend/assets/editions.json', import.meta.url))
const text = JSON.stringify({ default: DEFAULT_EDITION, editions: EDITIONS }, null, 2) + '\n'
if (process.argv.includes('--check')) {
  let current = ''
  try {
    current = readFileSync(out, 'utf8')
  } catch {}
  if (current.replace(/\r\n/g, '\n') !== text) {
    console.error('backend/assets/editions.json no está al día: ejecuta `node scripts/export-editions.mjs`.')
    process.exit(1)
  }
} else {
  writeFileSync(out, text)
  console.log('escrito', out)
}
