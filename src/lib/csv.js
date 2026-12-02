const esc = (v) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Download a seating CSV (guests ordered by table, then seat). */
export function downloadSeatingCsv(guests, tables, fileLabel) {
  const header = ['Table', 'Seat', 'First Name', 'Last Name', 'Chinese Name', 'Affiliation', 'Original Company', 'Guest List', 'Job Title', 'Category', 'Pending', 'VIP Cocktail', 'Head Table', 'Attending Dinner', 'Email', 'Phone']
  const order = new Map(tables.map((t, i) => [t.id, i]))
  const rows = guests.slice()
    .sort((a, b) => (order.get(a.table_id) ?? 999) - (order.get(b.table_id) ?? 999) || (a.seat ?? 99) - (b.seat ?? 99))
    .map((g) => [g.table_id || '', g.seat || '', g.first_name, g.last_name, g.chinese_name, g.affiliation, g.original_company, g.list_owner, g.job_title, g.category, g.pending ? 'Y' : '', g.vip_cocktail ? 'Y' : '', g.head_table ? 'Y' : '', g.attending_dinner === false ? 'N' : 'Y', g.email, g.phone])
  const csv = [header, ...rows].map((r) => r.map(esc).join(',')).join('\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `cgcc-chicago-gala-seating-${fileLabel || new Date().toISOString().slice(0, 10)}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
