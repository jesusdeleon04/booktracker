// Dumps what the catalog looks like after each migration, on a throwaway in-memory Postgres (PGlite).
// Nothing here touches any real database.
//   npm i @electric-sql/pglite            (once, in any folder; then set PGLITE_DIR to that folder)
//   node dump_migration_steps.mjs --steps steps.json
//        every migration applied in order; the catalog rows after each one  (input of check_schema.py --build-expected)
//   node dump_migration_steps.mjs --state live.json --upto 20261206120000_book_files [--extra algo.sql ...] [--then-apply-all-twice]
//        a simulated database: migrations up to a point (+ extra SQL); one dump of its catalog (input of check_schema.py --live-rows)
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath, pathToFileURL } from 'node:url'

// PGlite is found next to this file, or in the folder named by PGLITE_DIR (where you ran `npm i @electric-sql/pglite`).
let PGlite
try { ;({ PGlite } = await import('@electric-sql/pglite')) } catch {
  const req = createRequire(path.join(process.env.PGLITE_DIR || '.', 'x.js'))
  ;({ PGlite } = await import(pathToFileURL(req.resolve('@electric-sql/pglite')).href))
}

const HERE = path.dirname(fileURLToPath(import.meta.url))
const MIG = path.join(HERE, '..', 'migrations')
const queries = JSON.parse(fs.readFileSync(path.join(HERE, 'catalog_queries.json'), 'utf8'))
delete queries._nota
const argv = process.argv.slice(2)
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null }
const many = (k) => argv.flatMap((a, i) => (a === k ? [argv[i + 1]] : []))
const files = fs.readdirSync(MIG).filter((f) => f.endsWith('.sql')).sort()

const db = new PGlite()
await db.exec(`
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create schema auth; create table auth.users (id uuid primary key default gen_random_uuid());
create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
create schema storage;
create table storage.buckets (id text primary key, name text, public boolean default false, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id uuid default gen_random_uuid(), bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql as $$ select string_to_array(name, '/') $$;
`)
const dump = async () => {
  const rows = {}
  for (const [name, sql] of Object.entries(queries)) rows[name] = (await db.query(sql)).rows.map((r) => Object.values(r))
  return rows
}
const apply = async (f) => db.exec(fs.readFileSync(path.join(MIG, f), 'utf8'))

if (opt('--steps')) {
  const steps = []
  for (const f of files) { await apply(f); steps.push({ migration: f.replace(/\.sql$/, ''), rows: await dump() }) }
  fs.writeFileSync(opt('--steps'), JSON.stringify(steps))
  console.log(`steps: ${steps.length} migrations -> ${opt('--steps')}`)
} else if (opt('--state')) {
  const upto = opt('--upto')
  for (const f of files) { await apply(f); if (f.startsWith(upto)) break }
  for (const x of many('--extra')) await db.exec(fs.readFileSync(x, 'utf8'))
  fs.writeFileSync(opt('--state'), JSON.stringify({ migration: 'simulated', rows: await dump() }))
  console.log(`state -> ${opt('--state')}`)
  if (argv.includes('--then-apply-all-twice')) {
    // idempotence on that state: every migration, twice, must run without errors
    const before = JSON.stringify(await dump())
    // a fingerprint of every row of every public table: the migrations must not change data
    const fingerprint = async () => {
      const out = {}
      for (const { relname } of (await db.query(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by 1`)).rows)
        out[relname] = (await db.query(`select count(*)::int as n, coalesce(md5(string_agg(t::text, '|' order by t::text)), '') as h from public."${relname}" t`)).rows[0]
      return out
    }
    const dataBefore = await fingerprint()
    for (const pass of [1, 2]) for (const f of files) {
      try { await apply(f); console.log(`pass${pass} OK   ${f}`) } catch (e) { console.log(`pass${pass} FAIL ${f} -> ${e.message.slice(0, 200)}`); process.exitCode = 1 }
    }
    fs.writeFileSync(opt('--state-after') || 'after.json', JSON.stringify({ migration: 'simulated-after', rows: await dump() }))
    console.log('catalog changed by applying them:', JSON.stringify(await dump()) !== before)
    const dataAfter = await fingerprint()
    const changed = Object.keys(dataBefore).filter((t) => JSON.stringify(dataBefore[t]) !== JSON.stringify(dataAfter[t]))
    console.log('rows in tables that already existed:', Object.values(dataBefore).reduce((a, x) => a + x.n, 0), '| tables whose data changed:', changed.length ? changed.join(', ') : 'none')
  }
} else {
  console.log('usage: --steps out.json | --state out.json --upto <migration prefix> [--extra file.sql]... [--then-apply-all-twice [--state-after file]]')
}
