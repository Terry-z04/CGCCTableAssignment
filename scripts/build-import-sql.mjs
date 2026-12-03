#!/usr/bin/env node
// Turn an RSVP workbook (.xlsx / .csv) into SQL you paste into Supabase → SQL Editor.
//
//   node scripts/build-import-sql.mjs <file> [--sheet "General Attendance"] [--direct] [--out path.sql]
//        [--owner Ray] [--vip] [--head] [--assign L1,L2]
//
//   --owner NAME   tag every guest with whose list they came from (shown as a coloured tag)
//   --vip          mark every guest in the file as VIP
//   --head         tag everyone in the file "Head table"
//   --assign T,..  seat guests in file order at these tables (fills each table's seats, rest unseated)
//
//   default   → stages the rows as a pending import; the app then shows the review pop-up
//               so the team picks what to keep / override.
//   --direct  → inserts straight into `guests` (use ONLY for the very first load into an empty table).
//
// Output goes to supabase/imports/ which is git-ignored: it contains guest contact details,
// so never commit it to the public repo.
import fs from 'node:fs'
import path from 'node:path'
import readExcelFile from 'read-excel-file/node'
import Papa from 'papaparse'
import { parseGuestRows, pickSheet, applyBatchOptions, applyTableShapes } from '../src/lib/importParser.js'
import { readMerges, readShapes, fillMerged } from '../src/lib/xlsxMerges.js'

const args = process.argv.slice(2)
const file = args.find((a) => !a.startsWith('--') && !args[args.indexOf(a) - 1]?.match(/^--(sheet|out|owner|assign)$/))
const opt = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : undefined }
const direct = args.includes('--direct')
if (!file) { console.error('Usage: node scripts/build-import-sql.mjs <file.xlsx|file.csv> [--sheet NAME] [--direct] [--out FILE]'); process.exit(1) }

let sheets
if (/\.csv$/i.test(file)) sheets = [{ sheet: path.basename(file), data: Papa.parse(fs.readFileSync(file, 'utf8')).data }]
else {
  const buf = fs.readFileSync(file)
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
  sheets = fillMerged(await readExcelFile(file), await readMerges(ab))
  // Table numbers drawn as circles next to each block of rows (e.g. Ray's list)
  const shapes = await readShapes(ab)
  for (const s of sheets) {
    const res = applyTableShapes(s.data, shapes[s.sheet])
    s.data = res.data
    if (res.tables.length) console.error(`${s.sheet}: table circles → ${res.tables.map((t) => `${t.table} (rows ${t.rows[0]}–${t.rows[1]})`).join(', ')}`)
    if (res.conflicts.length) console.error(`${s.sheet}: more than one circle, left unseated: ${JSON.stringify(res.conflicts)}`)
  }
}

const sheet = opt('sheet') ? sheets.find((s) => s.sheet === opt('sheet')) : pickSheet(sheets)
if (!sheet) { console.error('No sheet with guest columns found. Sheets:', sheets.map((s) => s.sheet).join(', ')); process.exit(1) }
const { records: parsed, skipped } = parseGuestRows(sheet.data)
const owner = opt('owner')
const assignTo = (opt('assign') || '').split(',').map((t) => t.trim().toUpperCase()).filter(Boolean)
const { records, seated, leftOver } = applyBatchOptions(parsed, {
  owner, vip: args.includes('--vip'), headTable: args.includes('--head'), assign: assignTo.map((id) => ({ id, capacity: /^L\d$/.test(id) ? 22 : 12 })),
})

const q = (v) => (v === null || v === undefined || v === '' ? 'null' : `'${String(v).replace(/'/g, "''")}'`)
const b = (v) => (v ? 'true' : 'false')
const n = (v) => (Number.isFinite(v) ? String(v) : 'null')
const label = `${owner ? owner + "'s list · " : ''}${path.basename(file)} · ${sheet.sheet}`

let sql = `-- Generated ${new Date().toISOString()} from ${label}\n-- ${records.length} guests (${skipped} empty rows skipped)\n-- CONTAINS PERSONAL DATA — do not commit.\nbegin;\n`
if (direct) {
  sql += `-- Direct load: only for an empty guest list\ndo $$ begin if exists (select 1 from public.guests) then raise exception 'guests table is not empty – use the staged import instead'; end if; end $$;\n`
  sql += 'insert into public.guests (first_name,last_name,chinese_name,affiliation,original_company,list_owner,attending_dinner,head_table,job_title,email,phone,category,pending,vip_cocktail,members_meeting,table_id,seat,source,source_ref) values\n'
  sql += records.map((r) => `(${[q(r.first_name), q(r.last_name), q(r.chinese_name), `'${(r.affiliation || '').replace(/'/g, "''")}'`, q(r.original_company), q(r.list_owner), b(r.attending_dinner !== false), b(r.head_table), q(r.job_title), q(r.email), q(r.phone), q(r.category), b(r.pending), b(r.vip_cocktail), b(r.members_meeting), q(r.table_id), n(r.seat), q('import'), q(r.source_ref)].join(',')})`).join(',\n')
  sql += ';\n'
} else {
  sql += `with b as (insert into public.import_batches (label, source, row_count) values (${q(label)}, 'cowork', ${records.length}) returning id)\n`
  sql += 'insert into public.import_rows (batch_id, row_num, data)\nselect b.id, v.row_num, v.data::jsonb from b, (values\n'
  sql += records.map((r) => `  (${r.row_num}, ${q(JSON.stringify(r))})`).join(',\n')
  sql += '\n) as v(row_num, data);\n'
}
sql += 'commit;\n'

const out = opt('out') || path.join('supabase', 'imports', `${direct ? 'initial-load' : 'staged'}-${path.basename(file).replace(/\.[^.]+$/, '').replace(/[^\w-]+/g, '_')}.sql`)
fs.mkdirSync(path.dirname(out), { recursive: true })
fs.writeFileSync(out, sql)
console.log(`${records.length} guests from "${sheet.sheet}" → ${out} (${direct ? 'direct insert' : 'staged for review'})${assignTo.length ? ` · seated ${seated} at ${assignTo.join(', ')}${leftOver ? `, ${leftOver} left unseated` : ''}` : ''}`)
