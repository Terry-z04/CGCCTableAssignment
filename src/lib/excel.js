import { personKey } from './names.js'
// Excel export of the guest list and seating (values are written exactly as stored).
import { tableSortKey } from './layout.js'
import { ownerColor } from '../components/Owner.jsx'
import { findDuplicatePairs, findSeatingIssues } from './issues.js'

const HEADER = { fontWeight: 'bold', textColor: '#ffffff', backgroundColor: '#1a2340' }
const PREMIUM_FILL = '#f6edcf'
const UNSEATED_FILL = '#fde4e1'
const OPEN_FILL = '#fff4d6'
const OVER_FILL = '#fde4e1'

const txt = (v) => ({ type: String, value: v === null || v === undefined || v === '' ? null : String(v) })
const num = (v) => ({ type: Number, value: Number.isFinite(v) ? v : null })
const yn = (b) => txt(b ? 'Y' : '')
const ownerCell = (g) => {
  if (!g?.list_owner) return txt(null)
  const c = ownerColor(g.list_owner)
  return { ...txt(g.list_owner), fontWeight: 'bold', textColor: c.fg, backgroundColor: c.bg }
}
// Light row tint per guest list so Jie's (red) and Ray's (blue) guests stand out
const OWNER_TINT = { jie: '#fdf0ee', ray: '#e8f0fd' }
const ownerTint = (g) => OWNER_TINT[(g?.list_owner || '').trim().toLowerCase()]
const tint = (cells, g, from = 0) => {
  const bg = ownerTint(g)
  return bg ? cells.map((c, i) => (i >= from && !c.backgroundColor ? { ...c, backgroundColor: bg } : c)) : cells
}
const head = (labels) => labels.map((l) => ({ value: l, ...HEADER }))
const fullName = (g) => [g.first_name, g.last_name].filter(Boolean).join(' ')

function tableType(t) {
  if (!t) return ''
  if (t.kind === 'long') return 'Head'
  return t.is_premium ? 'Premium' : 'Round'
}

export function chicagoDate(d = new Date()) {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) // YYYY-MM-DD
}

/** Build the three sheets: By Table, Guests A-Z, Table Summary. */
export function buildSeatingSheets(guests, tables, { dismissed = new Set(), profiles = [] } = {}) {
  const roleByKey = new Map(profiles.filter((p) => p.program_role).map((p) => [p.name_key, p.program_role]))
  const roleOf = (g) => roleByKey.get(personKey(g.first_name, g.last_name)) || ''
  const addrByKey = new Map(profiles.filter((p) => p.address_as).map((p) => [p.name_key, p.address_as]))
  const addrOf = (g) => addrByKey.get(personKey(g.first_name, g.last_name)) || ''
  const sortedTables = tables.slice().sort((a, b) => tableSortKey(a) - tableSortKey(b))
  const order = new Map(sortedTables.map((t, i) => [t.id, i]))
  const byId = new Map(tables.map((t) => [t.id, t]))

  // 1. By Table — every seat of every table (open seats included), then unseated guests
  const cmpGuest = (a, b) =>
    (a.seat ?? 999) - (b.seat ?? 999) ||
    (a.affiliation || '').localeCompare(b.affiliation || '') ||
    fullName(a).localeCompare(fullName(b))
  const guestCells = (g) => [
    txt(g.first_name), txt(g.last_name), txt(g.chinese_name), txt(g.affiliation), txt(g.original_company), txt(g.job_title), txt(g.category),
    yn(g.pending), yn(g.vip_cocktail), yn(g.head_table), yn(g.members_meeting), txt(g.email), txt(g.phone), txt(g.notes), txt(roleOf(g)), txt(addrOf(g)),
  ]
  const EMPTY_GUEST = Array.from({ length: 16 }, () => txt(null))
  const STATUS_STYLE = {
    Seated: {},
    'TBD name': { textColor: '#8a6400' },
    OPEN: { fontWeight: 'bold', textColor: '#8a6400', backgroundColor: OPEN_FILL },
    'No seat #': { fontWeight: 'bold', textColor: '#b45309' },
    'Same seat #': { fontWeight: 'bold', textColor: '#d92d20' },
    'Over capacity': { fontWeight: 'bold', textColor: '#d92d20', backgroundColor: OVER_FILL },
    'Not at dinner': { textColor: '#667085', backgroundColor: '#f2f4f7' },
    Unseated: { fontWeight: 'bold', textColor: '#d92d20', backgroundColor: UNSEATED_FILL },
  }
  const row = (t, tableLabel, seat, status, g, firstOfTable) => {
    const tableFill = !t ? (status === 'Not at dinner' ? '#f2f4f7' : UNSEATED_FILL) : t.is_premium ? PREMIUM_FILL : undefined
    const rowFill = status === 'OPEN' ? OPEN_FILL : undefined
    const border = firstOfTable ? { topBorderStyle: 'medium', topBorderColor: '#1a2340' } : {}
    const cells = [
      { ...txt(tableLabel), fontWeight: 'bold', ...(tableFill ? { backgroundColor: tableFill } : {}) },
      num(seat),
      { ...txt(status), ...STATUS_STYLE[status] },
      ownerCell(g),
      txt(tableType(t)),
      ...(g ? tint(guestCells(g), g) : EMPTY_GUEST),
    ]
    return cells.map((c, i) => ({ ...(rowFill && i > 0 && !c.backgroundColor ? { backgroundColor: rowFill } : {}), ...c, ...border }))
  }

  const byTableRows = [
    head(['Table', 'Seat', 'Status', 'Guest List', 'Table Type', 'First Name', 'Last Name', 'Chinese Name', 'Affiliation', 'Original Company', 'Job Title',
      'Category', 'Pending', 'VIP Cocktail', 'Head Table', 'Members Meeting', 'Email', 'Phone', 'Notes', 'Program Role', 'Address As']),
  ]
  const guestsAt = new Map()
  for (const g of guests) if (g.table_id && byId.has(g.table_id)) guestsAt.set(g.table_id, [...(guestsAt.get(g.table_id) || []), g])
  for (const t of sortedTables) {
    const list = (guestsAt.get(t.id) || []).slice().sort(cmpGuest)
    const bySeat = new Map()
    const extra = []
    for (const g of list) {
      if (g.seat && g.seat >= 1 && g.seat <= t.capacity) {
        if (!bySeat.has(g.seat)) bySeat.set(g.seat, [])
        bySeat.get(g.seat).push(g)
      } else extra.push(g)
    }
    let first = true
    const push = (seat, status, g) => { byTableRows.push(row(t, t.id, seat, status, g, first)); first = false }
    for (let seat = 1; seat <= t.capacity; seat++) {
      const at = bySeat.get(seat) || []
      if (!at.length) { push(seat, 'OPEN', null); continue }
      at.forEach((g, i) => push(seat, i === 0 ? (fullName(g) ? 'Seated' : 'TBD name') : 'Same seat #', g))
    }
    for (const g of extra) push(g.seat ?? null, g.seat ? 'Over capacity' : 'No seat #', g)
  }
  let firstUnseated = true
  for (const g of guests.filter((x) => (!x.table_id || !byId.has(x.table_id)) && x.attending_dinner !== false).sort(cmpGuest)) {
    byTableRows.push(row(null, 'Unseated', null, 'Unseated', g, firstUnseated))
    firstUnseated = false
  }
  // On the guest list but not at the gala dinner: listed last, no table
  let firstOff = true
  for (const g of guests.filter((x) => !x.table_id && x.attending_dinner === false).sort(cmpGuest)) {
    byTableRows.push(row(null, 'No dinner', null, 'Not at dinner', g, firstOff))
    firstOff = false
  }

  // 2. Guests A-Z — for the check-in desk
  const az = guests.slice().sort((a, b) => {
    const ka = (a.last_name || a.first_name || '').toLowerCase()
    const kb = (b.last_name || b.first_name || '').toLowerCase()
    if (!ka !== !kb) return ka ? -1 : 1 // TBD placeholders last
    return ka.localeCompare(kb) || (a.first_name || '').localeCompare(b.first_name || '')
  })
  const azRows = [
    head(['Last Name', 'First Name', 'Chinese Name', 'Affiliation', 'Original Company', 'VIP', 'Head Table', 'Address As', 'Program Role', 'Guest List', 'Table', 'Seat']),
    ...az.map((g) => tint([
      txt(g.last_name || (!g.first_name ? 'TBD' : '')), txt(g.first_name), txt(g.chinese_name), txt(g.affiliation),
      txt(g.original_company), { ...txt(g.vip_cocktail ? '★' : ''), textColor: '#b08a00' }, { ...txt(g.head_table ? 'Head table' : ''), fontWeight: 'bold', textColor: '#1a2340' }, txt(addrOf(g)), txt(roleOf(g)), ownerCell(g),
      { ...txt(g.table_id || (g.attending_dinner === false ? 'Not at dinner' : 'Unseated')), fontWeight: 'bold' }, num(g.seat),
    ], g)),
  ]

  // 3. Table Summary
  const seatedAt = new Map()
  for (const g of guests) if (g.table_id) seatedAt.set(g.table_id, [...(seatedAt.get(g.table_id) || []), g])
  const summaryRows = [
    head(['Table', 'Type', 'Capacity', 'Seated', 'Open', 'Affiliations', 'Notes']),
    ...sortedTables.map((t) => {
      const list = seatedAt.get(t.id) || []
      const companies = [...new Set(list.map((g) => g.affiliation).filter(Boolean))].join('; ')
      const open = t.capacity - list.length
      return [
        { ...txt(t.id), fontWeight: 'bold', ...(t.is_premium ? { backgroundColor: PREMIUM_FILL } : {}) },
        txt(tableType(t)), num(t.capacity), num(list.length),
        { ...num(open), ...(open < 0 ? { textColor: '#d92d20', fontWeight: 'bold' } : {}) },
        txt(companies), txt(t.notes),
      ]
    }),
    [txt('Unseated'), txt(''), num(null), num(guests.filter((g) => !g.table_id && g.attending_dinner !== false).length), num(null), txt(''), txt('')],
    [txt('Not at dinner'), txt(''), num(null), num(guests.filter((g) => !g.table_id && g.attending_dinner === false).length), num(null), txt(''), txt('')],
  ]

  // 4. Check — possible duplicates and seating problems (same as the app's Check tab)
  const guestRow = (issue, detail, g, first) => [
    { ...txt(first ? issue : ''), fontWeight: 'bold' }, txt(first ? detail : ''),
    txt(fullName(g) || 'TBD'), txt(g.chinese_name), ownerCell(g), txt(g.affiliation), txt(g.original_company),
    { ...txt(g.table_id || (g.attending_dinner === false ? 'Not at dinner' : 'Unseated')), fontWeight: 'bold' }, num(g.seat), txt(g.email),
  ].map((c) => (first ? { ...c, topBorderStyle: 'thin', topBorderColor: '#98a2b3' } : c))
  const checkRows = [head(['Issue', 'Detail', 'Name', 'Chinese Name', 'Guest List', 'Affiliation', 'Original Company', 'Table', 'Seat', 'Email'])]
  for (const p of findDuplicatePairs(guests, dismissed)) {
    const across = (p.a.list_owner || '') !== (p.b.list_owner || '')
    const detail = `${p.reasons.join(', ')} · ${across ? 'across lists' : 'same list'}`
    checkRows.push(guestRow('Possible duplicate', detail, p.a, true), guestRow('', '', p.b, false))
  }
  for (const sec of findSeatingIssues(guests, tables)) {
    for (const it of sec.items) it.guests.forEach((g, i) => checkRows.push(guestRow(sec.title, it.text, g, i === 0)))
  }
  if (checkRows.length === 1) checkRows.push([txt('No issues found'), ...Array.from({ length: 9 }, () => txt(null))])

  const w = (...widths) => widths.map((width) => ({ width }))
  return [
    { sheet: 'By Table', data: byTableRows, stickyRowsCount: 1, columns: w(9, 6, 13, 10, 10, 16, 16, 12, 36, 24, 30, 20, 8, 11, 11, 15, 30, 16, 24, 30, 26) },
    { sheet: 'Guests A-Z', data: azRows, stickyRowsCount: 1, columns: w(18, 18, 12, 36, 24, 5, 11, 26, 30, 10, 10, 6) },
    { sheet: 'Table Summary', data: summaryRows, stickyRowsCount: 1, columns: w(9, 10, 9, 8, 7, 70, 30) },
    { sheet: 'Check', data: checkRows, stickyRowsCount: 1, columns: w(30, 40, 24, 12, 10, 34, 30, 10, 6, 30) },
  ]
}

/** Build and download "CGCC-Chicago-Gala-Seating-<label>.xlsx". */
export async function downloadSeatingExcel(guests, tables, label = chicagoDate(), profiles = []) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  let dismissed = new Set()
  try { dismissed = new Set(JSON.parse(localStorage.getItem('cgcc.notDuplicates') || '[]')) } catch { /* not in a browser */ }
  await writeExcelFile(buildSeatingSheets(guests, tables, { dismissed, profiles }), { fontFamily: 'Calibri', fontSize: 11 })
    .toFile(`CGCC-Chicago-Gala-Seating-${label}.xlsx`)
}
