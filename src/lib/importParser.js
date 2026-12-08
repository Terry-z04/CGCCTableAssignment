import { similarAffiliation } from './similar.js'
// Turns rows from the RSVP sheet (xlsx / csv / Google Sheets export) into guest records.
// Pure JS so it runs in the browser and in Node (scripts/build-import-sql.mjs).

const HEADER_ALIASES = {
  table: ['table', 'table #', 'table no', 'table number', 'seat', 'table-seat'],
  affiliation: ['company name', 'company', 'affiliation', 'organization', 'organisation'],
  original_company: ['original company', 'guest company', 'company (original)', 'actual company', 'own company'],
  host: ['host', 'host company', 'hosted by', 'table host', 'seated with', 'guest of', 'affiliated with'],
  first_name: ['first name', 'first', 'given name'],
  last_name: ['last name', 'last', 'surname', 'family name'],
  full_name: ['name', 'full name', 'guest name'],
  chinese_name: ['chinese name', '中文名', '中文姓名'],
  job_title: ['job title', 'title', 'position'],
  email: ['email', 'e-mail', 'email address'],
  phone: ['phone number', 'phone', 'mobile', 'cell'],
  members_meeting: ['members meeting', '12/7 members meeting', '12.7members meeting'],
  vip_cocktail: ['vip cocktail', 'vip'],
  comment: ['comment', 'category', 'type', 'guest type'],
  dinner: ['gala dinner', 'dinner', 'attending dinner'],
}

const clean = (v) => {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString()
  return String(v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim()
}

const norm = (s) => clean(s).toLowerCase()
/** Blank-equivalents in optional fields ("-", "—") count as empty. */
const opt = (v) => { const c = clean(v); return /^[-\u2013\u2014.\s]*$/.test(c) ? '' : c }

// Values of the 2nd "Comment" column that describe the guest (tier / category), not a hosting company
const TIER = /^(associate member|member|vice chairman|chairman|board director|director|sponsor|pending confirmation|chinese delegation|special guest|eventbrite registrant|exhibitor|staff|photographer|volunteer|members meeting only|press|vip|none|n\/a)$/i
const isTierNote = (v) => {
  const parts = clean(v).split(/[，,/;、]+/).map((x) => x.trim()).filter(Boolean)
  return parts.length > 0 && parts.every((p) => TIER.test(p))
}

/** Find the header row (the first row containing a "first name" and a "company" style column). */
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = (rows[i] || []).map(norm)
    const has = (key) => cells.some((c) => HEADER_ALIASES[key].includes(c))
    if ((has('first_name') || has('full_name')) && has('affiliation')) {
      const map = {}
      cells.forEach((c, idx) => {
        for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
          if (!aliases.includes(c)) continue
          if (map[key] === undefined) map[key] = idx
          // The RSVP sheet has two "Comment" columns: the 2nd names the hosting company (or a member tier)
          else if (key === 'comment' && map.comment2 === undefined) map.comment2 = idx
        }
      })
      return { index: i, map }
    }
  }
  return null
}

/** Table ids: 1–14 → 'P1'…'P14', 15+ → '15'…, long tables 'L1'/'L2'. */
export function tableIdFromNumber(n) {
  if (!Number.isFinite(n) || n <= 0) return null
  return n <= 14 ? `P${n}` : String(n)
}

/**
 * Parse the Table cell. The sheet uses "table-seat" codes ("5-7", "P-24-3"), but Excel/Sheets
 * turns "1-1" … "12-31" into dates, so a Date is read as month=table, day=seat.
 */
export function parseTableCell(v) {
  if (v === null || v === undefined || v === '') return { table_id: null, seat: null, code: '' }
  if (v instanceof Date) {
    const t = v.getUTCMonth() + 1
    const s = v.getUTCDate()
    return { table_id: tableIdFromNumber(t), seat: s, code: `${t}-${s}` }
  }
  if (typeof v === 'number') {
    // Raw Excel date serial (when read without date parsing)
    if (v > 40000) {
      const d = new Date(Math.round((v - 25569) * 86400 * 1000))
      return parseTableCell(d)
    }
    // "3.01" / "45.12" typed as numbers = table 3 seat 1 / table 45 seat 12 (3.1 is how Excel stores 3.10)
    const t = Math.trunc(v)
    const seat = Math.round((v - t) * 100)
    if (seat > 0) return { table_id: tableIdFromNumber(t), seat, code: `${t}-${seat}` }
    return { table_id: tableIdFromNumber(t), seat: null, code: String(t) }
  }
  const s = clean(v).toUpperCase()
  // Long tables: "L1", "L1-3", "LONG 1", "LONG TABLE 2-5"
  let m = s.match(/^L(?:ONG)?(?:\s*TABLE)?\s*-?\s*([12])(?:\s*-\s*(\d+))?$/)
  if (m) return { table_id: `L${m[1]}`, seat: m[2] ? +m[2] : null, code: s }
  // "P-5-7", "P5-7", "5-7", "5", "P5", "5/7" (Sheets date-ish), "TABLE 5"
  m = s.match(/^(?:TABLE\s*)?P?\s*-?\s*(\d{1,2})(?:\s*[-/.]\s*(\d{1,2}))?/)
  if (m) {
    const t = +m[1]
    return { table_id: tableIdFromNumber(t), seat: m[2] ? +m[2] : null, code: m[2] ? `${t}-${+m[2]}` : String(t) }
  }
  return { table_id: null, seat: null, code: s }
}

/** "Angel Yeast 3" → "Angel Yeast", "CGTN2" → "CGTN" (seat-count suffixes used in the sheet). */
export function cleanAffiliation(v) {
  const s = clean(v)
  if (!s || /^(none|n\/a)$/i.test(s)) return ''
  const stripped = s.replace(/\s*\d{1,2}$/, '').trim()
  return stripped || s
}

/** "BDO - Taft Law" → { host: 'BDO', original: 'Taft Law' } (also en/em dashes); otherwise no original. */
export function splitHostCompany(raw) {
  const m = clean(raw).match(/^(.+?)\s+[-\u2013\u2014]\s+(.+)$/)
  return m ? { host: m[1].trim(), original: m[2].trim() } : { host: clean(raw), original: '' }
}

const yes = (v) => /^(y|yes|true|1|✓|x)$/i.test(clean(v))
/** VIP cocktail column: "Y", "Yes", or "VIP R" (VIP reception) all mean yes. */
const yesVip = (v) => yes(v) || /^vip\b/i.test(clean(v))
/** "Gala Dinner" column: explicit No / "No dinner" → false; blank → unknown (null). */
const dinnerFlag = (v) => { const c = clean(v); return !c ? null : /^no\b/i.test(c) ? false : true }
// Words that mark a guest category; anything else in a Comment column is kept as a note
const CATEGORY_WORDS = /^(sponsor|member|associate member|chinese delegation|press|special guest|eventbrite registrant|exhibitor|staff|volunteer|photographer|members meeting only|vip|guest)$/i
const isCategory = (v) => clean(v).split(/[\/，,]+/).map((x) => x.trim()).filter(Boolean)
  .every((x) => CATEGORY_WORDS.test(x) || /^pending confirmation$/i.test(x))

function parseCategory(raw) {
  const s = clean(raw)
  if (!s) return { category: '', pending: false }
  const pending = /pending/i.test(s)
  const category = s.replace(/\/?\s*pending confirmation/i, '').replace(/\/$/, '').trim()
  return { category, pending }
}

/**
 * rows: array of arrays (first sheet or a chosen sheet).
 * Returns { records, skipped, headerFound }.
 */
export function parseGuestRows(rows) {
  const header = findHeader(rows)
  if (!header) return { records: [], skipped: rows.length, headerFound: false }
  const { index, map } = header
  const get = (r, key) => (map[key] === undefined ? '' : r[map[key]])
  const records = []
  let skipped = 0
  // A company label repeated on many rows ("Dr. Vijay team 1" for a whole table) is a table label: keep its number.
  // A label numbered per row ("Angel Yeast 1", "Angel Yeast 2"…) is a seat count: drop the number.
  const affCount = new Map()
  for (let i = index + 1; i < rows.length; i++) {
    const v = clean(get(rows[i] || [], 'affiliation'))
    if (v) affCount.set(v, (affCount.get(v) || 0) + 1)
  }
  const tidyAff = (v) => ((affCount.get(v) || 0) > 1 && /\d$/.test(v) ? v : cleanAffiliation(v))
  for (let i = index + 1; i < rows.length; i++) {
    const r = rows[i] || []
    let first = clean(get(r, 'first_name'))
    let last = clean(get(r, 'last_name'))
    if (!first && !last && map.full_name !== undefined) {
      const parts = clean(get(r, 'full_name')).split(' ')
      first = parts.shift() || ''
      last = parts.join(' ')
    }
    if (/^none$/i.test(first)) first = ''
    if (/^none$/i.test(last)) last = ''
    const affiliationRaw = clean(get(r, 'affiliation'))
    // "BDO - Taft Law" = seated with host BDO, guest's own company Taft Law
    const split = splitHostCompany(affiliationRaw)
    let affiliation = /^none$/i.test(split.host) ? '' : split.host === affiliationRaw ? tidyAff(affiliationRaw) : cleanAffiliation(split.host)
    let original_company = clean(get(r, 'original_company')) || split.original
    // A hosting company named in a "Host" or 2nd "Comment" column: group the guest under the host and
    // keep the company they wrote as their original company (e.g. Eton ICT hosted by CGCC-USA).
    let host = clean(get(r, 'host')) || clean(get(r, 'comment2'))
    if (host && !isTierNote(host)) {
      host = cleanAffiliation(host)
      if (!affiliation) affiliation = host
      else if (!similarAffiliation(host, affiliation)) {
        original_company = original_company || clean(split.host)
        affiliation = host
      }
    }
    const tableCell = parseTableCell(get(r, 'table'))
    const commentRaw = clean(get(r, 'comment'))
    const { category, pending } = isCategory(commentRaw) ? parseCategory(commentRaw) : { category: '', pending: false }
    const commentNote = commentRaw && !isCategory(commentRaw) && !/^[-\u2013\u2014.`'"\s]*$/.test(commentRaw) ? commentRaw : ''
    const rec = {
      row_num: i + 1,
      first_name: first,
      last_name: last,
      chinese_name: opt(get(r, 'chinese_name')),
      affiliation,
      original_company,
      job_title: opt(get(r, 'job_title')),
      email: opt(get(r, 'email')).toLowerCase(),
      phone: opt(get(r, 'phone')),
      category,
      pending,
      vip_cocktail: yesVip(get(r, 'vip_cocktail')),
      members_meeting: yes(get(r, 'members_meeting')),
      table_id: tableCell.table_id,
      seat: tableCell.seat,
      source_ref: tableCell.code,
      notes: commentNote,
      dinner: dinnerFlag(get(r, 'dinner')),
    }
    // Not at the gala dinner: "Gala Dinner" = No, or "Members Meeting only". Stays on the guest list, never seated.
    rec.attending_dinner = rec.dinner === false || /members meeting only/i.test(category) ? false : true
    // A note typed across the row ("VIP reception ONLY, not for dinner…" merged over all columns) is not a guest
    if (rec.first_name && rec.first_name === rec.last_name && (rec.first_name === affiliationRaw || !affiliationRaw) && rec.first_name.length > 25) {
      skipped++
      continue
    }
    // Skip rows that have nothing but a table code
    // (a total typed at the bottom, e.g. "276" in the Email column, is not a guest either)
    if (!rec.first_name && !rec.last_name && !rec.affiliation && !/@/.test(rec.email || '')) {
      skipped++
      continue
    }
    // No company given yet: stored as "TBD" so they group together and are easy to find
    if (!rec.affiliation) rec.affiliation = 'TBD'
    records.push(rec)
  }
  return { records, skipped, headerFound: true }
}

/**
 * Some lists (e.g. Ray's) mark tables with a numbered circle drawn next to each block of rows instead of a
 * Table column. Blocks are separated by an empty row; a row with only its seat counter is an open seat.
 * Adds a "Table" column ("32-1", "32-2"…) to the sheet's rows so the normal parser seats everyone.
 * Leaves the sheet alone when it already has a Table column or a block's circles disagree.
 * Returns { data, tables: [{ table, rows: [first,last] (1-based), count }], conflicts: [...] }.
 */
export function applyTableShapes(data, shapes = []) {
  const header = findHeader(data)
  const tableShapes = shapes.filter((s) => /^(p|l)?\s*\d{1,2}$/i.test(s.text.trim()))
  if (!header || header.map.table !== undefined || !tableShapes.length) return { data, tables: [], conflicts: [] }
  const { index, map } = header
  // A separator has no seat counter, name, company or email (it may repeat a sub-header such as "VIP Cocktail")
  const cols = new Set([0, 1, 2, ...['affiliation', 'first_name', 'last_name', 'full_name', 'chinese_name', 'email'].map((k) => map[k]).filter((c) => c !== undefined)])
  const isSeparator = (r) => [...cols].every((c) => r?.[c] === null || r?.[c] === undefined || String(r[c]).trim() === '')
  const blocks = []
  let cur = null
  for (let i = index + 1; i < data.length; i++) {
    if (isSeparator(data[i])) { cur = null; continue }
    if (!cur) { cur = { start: i, end: i, rows: [] }; blocks.push(cur) }
    cur.rows.push(i)
    cur.end = i
  }
  const tables = []
  const conflicts = []
  const out = data.map((r) => (r ? [...r] : []))
  const col = Math.max(...out.slice(0, index + 1).map((r) => r.length), ...Object.values(map).map((c) => c + 1))
  out[index][col] = 'Table'
  for (const b of blocks) {
    const labels = [...new Set(tableShapes
      .filter((s) => { const mid = (s.r1 + s.r2) / 2; return mid >= b.start - 1 && mid <= b.end + 1 })
      .map((s) => s.text.trim().toUpperCase().replace(/\s+/g, '')))]
    if (labels.length !== 1) { if (labels.length > 1) conflicts.push({ rows: [b.start + 1, b.end + 1], labels }); continue }
    const t = labels[0]
    b.rows.forEach((i, k) => { out[i][col] = `${t}-${k + 1}` })
    tables.push({ table: t, rows: [b.start + 1, b.end + 1], count: b.rows.length })
  }
  return { data: out, tables, conflicts }
}

/** Pick the most likely guest-list sheet from a workbook ([{sheet, data}]). */
export function pickSheet(sheets) {
  const preferred = sheets.find((s) => /general attendance/i.test(s.sheet) && !/copy/i.test(s.sheet))
  if (preferred && findHeader(preferred.data)) return preferred
  return sheets.find((s) => findHeader(s.data)) || null
}

/**
 * Options applied to a whole file when it is staged:
 *  owner  – whose guest list it is (tag on every guest)
 *  vip    – mark everyone VIP
 *  assign – [{ id, capacity }] tables to seat named guests at, in file order (rows that already have a table keep it)
 * Returns { records, seated, leftOver }.
 */
export function applyBatchOptions(records, { owner = '', vip = false, headTable = false, assign = [] } = {}) {
  const slots = assign.flatMap((t) => Array.from({ length: t.capacity }, (_, i) => ({ table_id: t.id, seat: i + 1 })))
  let n = 0
  let leftOver = 0
  const out = records.map((r) => {
    const o = { ...r }
    if (owner) o.list_owner = owner
    if (vip) o.vip_cocktail = true
    if (headTable) o.head_table = true
    if (slots.length && (r.first_name || r.last_name) && !r.table_id && r.attending_dinner !== false && r.dinner !== false) {
      const s = slots[n++]
      if (s) Object.assign(o, s, { source_ref: `${s.table_id}-${s.seat}` })
      else leftOver++
    }
    return o
  })
  return { records: out, seated: Math.min(n, slots.length), leftOver }
}
