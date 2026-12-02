const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const yn = (v) => (v ? 'Y' : '')

/** Every guest field the app stores (internal ids and import bookkeeping left out). */
export const CSV_COLUMNS = [
  ['Table', (g) => g.table_id || ''],
  ['Seat', (g) => g.seat || ''],
  ['Table Type', (g, t) => (!t ? '' : t.kind === 'long' ? 'Long' : t.is_premium ? 'Premium' : 'Round')],
  ['Status', (g, t) => (t ? 'Seated' : g.attending_dinner === false ? 'Not at dinner' : 'Unseated')],
  ['First Name', (g) => g.first_name],
  ['Last Name', (g) => g.last_name],
  ['Chinese Name', (g) => g.chinese_name],
  ['Affiliation', (g) => g.affiliation],
  ['Original Company', (g) => g.original_company],
  ['Guest List', (g) => g.list_owner],
  ['Job Title', (g) => g.job_title],
  ['Category', (g) => g.category],
  ['Pending', (g) => yn(g.pending)],
  ['VIP Cocktail', (g) => yn(g.vip_cocktail)],
  ['Head Table', (g) => yn(g.head_table)],
  ['Attending Dinner', (g) => (g.attending_dinner === false ? 'N' : 'Y')],
  ['Members Meeting', (g) => yn(g.members_meeting)],
  ['Email', (g) => g.email],
  ['Phone', (g) => g.phone],
  ['Notes', (g) => g.notes],
]

/** CSV text: seated guests by table and seat, then unseated, then not at dinner. */
export function buildSeatingCsv(guests, tables) {
  const byId = new Map(tables.map((t) => [t.id, t]))
  const order = new Map(tables.map((t, i) => [t.id, i]))
  const rank = (g) => (byId.has(g.table_id) ? order.get(g.table_id) : g.attending_dinner === false ? 2000 : 1000)
  const rows = guests.slice()
    .sort((a, b) => rank(a) - rank(b) || (a.seat ?? 99) - (b.seat ?? 99) ||
      (a.affiliation || '').localeCompare(b.affiliation || '') || (a.last_name || '').localeCompare(b.last_name || ''))
    .map((g) => CSV_COLUMNS.map(([, get]) => get(g, byId.get(g.table_id))))
  return [CSV_COLUMNS.map(([h]) => h), ...rows].map((r) => r.map(esc).join(',')).join('\n')
}

/** Download a seating CSV (UTF-8 with BOM so Excel shows Chinese names correctly). */
export function downloadSeatingCsv(guests, tables, fileLabel) {
  const blob = new Blob(['﻿' + buildSeatingCsv(guests, tables)], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `cgcc-chicago-gala-seating-${fileLabel || new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
