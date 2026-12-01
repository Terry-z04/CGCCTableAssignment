// Turns rows from the RSVP sheet (xlsx / csv / Google Sheets export) into guest records.
// Pure JS so it runs in the browser and in Node (scripts/build-import-sql.mjs).

const HEADER_ALIASES = {
  table: ['table', 'table #', 'table no', 'table number', 'seat', 'table-seat'],
  affiliation: ['company name', 'company', 'affiliation', 'organization', 'organisation'],
  original_company: ['original company', 'guest company', 'company (original)', 'actual company', 'own company'],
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
}

const clean = (v) => {
  if (v === null || v === undefined) return ''
  if (v instanceof Date) return v.toISOString()
  return String(v).replace(/ /g, ' ').replace(/\s+/g, ' ').trim()
}

const norm = (s) => clean(s).toLowerCase()

/** Find the header row (the first row containing a "first name" and a "company" style column). */
export function findHeader(rows) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const cells = (rows[i] || []).map(norm)
    const has = (key) => cells.some((c) => HEADER_ALIASES[key].includes(c))
    if ((has('first_name') || has('full_name')) && has('affiliation')) {
      const map = {}
      cells.forEach((c, idx) => {
        for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
          if (map[key] === undefined && aliases.includes(c)) map[key] = idx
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
    return { table_id: tableIdFromNumber(Math.trunc(v)), seat: null, code: String(Math.trunc(v)) }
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
    const affiliation = /^none$/i.test(split.host) ? '' : cleanAffiliation(split.host)
    const original_company = clean(get(r, 'original_company')) || split.original
    const tableCell = parseTableCell(get(r, 'table'))
    const { category, pending } = parseCategory(get(r, 'comment'))
    const rec = {
      row_num: i + 1,
      first_name: first,
      last_name: last,
      chinese_name: clean(get(r, 'chinese_name')),
      affiliation,
      original_company,
      job_title: clean(get(r, 'job_title')),
      email: clean(get(r, 'email')).toLowerCase(),
      phone: clean(get(r, 'phone')),
      category,
      pending,
      vip_cocktail: yes(get(r, 'vip_cocktail')),
      members_meeting: yes(get(r, 'members_meeting')),
      table_id: tableCell.table_id,
      seat: tableCell.seat,
      source_ref: tableCell.code,
    }
    // Skip rows that have nothing but a table code
    if (!rec.first_name && !rec.last_name && !rec.affiliation && !rec.email) {
      skipped++
      continue
    }
    records.push(rec)
  }
  return { records, skipped, headerFound: true }
}

/** Pick the most likely guest-list sheet from a workbook ([{sheet, data}]). */
export function pickSheet(sheets) {
  const preferred = sheets.find((s) => /general attendance/i.test(s.sheet) && !/copy/i.test(s.sheet))
  if (preferred && findHeader(preferred.data)) return preferred
  return sheets.find((s) => findHeader(s.data)) || null
}
