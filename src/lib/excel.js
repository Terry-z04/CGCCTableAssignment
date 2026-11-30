// Excel export of the guest list and seating (values are written exactly as stored).
import { tableSortKey } from './layout.js'

const HEADER = { fontWeight: 'bold', color: '#ffffff', backgroundColor: '#1a2340' }
const PREMIUM_FILL = '#f6edcf'
const UNSEATED_FILL = '#fde4e1'

const txt = (v) => ({ type: String, value: v === null || v === undefined || v === '' ? null : String(v) })
const num = (v) => ({ type: Number, value: Number.isFinite(v) ? v : null })
const yn = (b) => txt(b ? 'Y' : '')
const head = (labels) => labels.map((l) => ({ value: l, ...HEADER }))
const fullName = (g) => [g.first_name, g.last_name].filter(Boolean).join(' ')

function tableType(t) {
  if (!t) return 'Unseated'
  if (t.kind === 'long') return 'Long'
  return t.is_premium ? 'Premium' : 'Round'
}

export function chicagoDate(d = new Date()) {
  return d.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }) // YYYY-MM-DD
}

/** Build the three sheets: By Table, Guests A-Z, Table Summary. */
export function buildSeatingSheets(guests, tables) {
  const sortedTables = tables.slice().sort((a, b) => tableSortKey(a) - tableSortKey(b))
  const order = new Map(sortedTables.map((t, i) => [t.id, i]))
  const byId = new Map(tables.map((t) => [t.id, t]))

  // 1. By Table — one row per guest, in floor-plan order, unseated last
  const byTable = guests.slice().sort((a, b) =>
    (order.get(a.table_id) ?? 9999) - (order.get(b.table_id) ?? 9999) ||
    (a.seat ?? 999) - (b.seat ?? 999) ||
    (a.affiliation || '').localeCompare(b.affiliation || '') ||
    fullName(a).localeCompare(fullName(b)))
  const byTableRows = [
    head(['Table', 'Seat', 'Table Type', 'First Name', 'Last Name', 'Chinese Name', 'Affiliation', 'Job Title',
      'Category', 'Pending', 'VIP Cocktail', 'Members Meeting', 'Email', 'Phone', 'Notes']),
    ...byTable.map((g) => {
      const t = byId.get(g.table_id)
      const fill = !g.table_id ? UNSEATED_FILL : t?.is_premium ? PREMIUM_FILL : undefined
      const tableCell = { ...txt(g.table_id || 'Unseated'), fontWeight: 'bold', ...(fill ? { backgroundColor: fill } : {}) }
      return [
        tableCell, num(g.seat), txt(tableType(t)), txt(g.first_name), txt(g.last_name), txt(g.chinese_name),
        txt(g.affiliation), txt(g.job_title), txt(g.category), yn(g.pending), yn(g.vip_cocktail), yn(g.members_meeting),
        txt(g.email), txt(g.phone), txt(g.notes),
      ]
    }),
  ]

  // 2. Guests A-Z — for the check-in desk
  const az = guests.slice().sort((a, b) => {
    const ka = (a.last_name || a.first_name || '').toLowerCase()
    const kb = (b.last_name || b.first_name || '').toLowerCase()
    if (!ka !== !kb) return ka ? -1 : 1 // TBD placeholders last
    return ka.localeCompare(kb) || (a.first_name || '').localeCompare(b.first_name || '')
  })
  const azRows = [
    head(['Last Name', 'First Name', 'Chinese Name', 'Affiliation', 'Table', 'Seat']),
    ...az.map((g) => [
      txt(g.last_name || (!g.first_name ? 'TBD' : '')), txt(g.first_name), txt(g.chinese_name), txt(g.affiliation),
      { ...txt(g.table_id || 'Unseated'), fontWeight: 'bold' }, num(g.seat),
    ]),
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
        { ...num(open), ...(open < 0 ? { color: '#d92d20', fontWeight: 'bold' } : {}) },
        txt(companies), txt(t.notes),
      ]
    }),
    [txt('Unseated'), txt(''), num(null), num(guests.filter((g) => !g.table_id).length), num(null), txt(''), txt('')],
  ]

  const w = (...widths) => widths.map((width) => ({ width }))
  return [
    { sheet: 'By Table', data: byTableRows, stickyRowsCount: 1, columns: w(9, 6, 10, 16, 16, 12, 36, 30, 20, 8, 11, 15, 30, 16, 24) },
    { sheet: 'Guests A-Z', data: azRows, stickyRowsCount: 1, columns: w(18, 18, 12, 40, 10, 6) },
    { sheet: 'Table Summary', data: summaryRows, stickyRowsCount: 1, columns: w(9, 10, 9, 8, 7, 70, 30) },
  ]
}

/** Build and download "CGCC-Chicago-Gala-Seating-<label>.xlsx". */
export async function downloadSeatingExcel(guests, tables, label = chicagoDate()) {
  const { default: writeExcelFile } = await import('write-excel-file/browser')
  await writeExcelFile(buildSeatingSheets(guests, tables), { fontFamily: 'Calibri', fontSize: 11 })
    .toFile(`CGCC-Chicago-Gala-Seating-${label}.xlsx`)
}
