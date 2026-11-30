import { useMemo, useState } from 'react'
import { useData, displayName, affLabel } from '../lib/store.jsx'

function csvEscape(v) {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export default function ListPage({ onEditGuest }) {
  const { tables, guests, stats } = useData()
  const [q, setQ] = useState('')
  const [showEmpty, setShowEmpty] = useState(false)
  const [kind, setKind] = useState('all') // all | premium | regular | long

  const needle = q.trim().toLowerCase()
  const match = (g) => !needle || [g.first_name, g.last_name, g.chinese_name, g.affiliation, g.category].join(' ').toLowerCase().includes(needle)

  const cards = useMemo(() => {
    const out = []
    const unseated = guests.filter((g) => !g.table_id)
    if (unseated.length && (kind === 'all')) out.push({ id: '__none', title: 'Unseated', capacity: null, list: unseated.sort((a, b) => affLabel(a.affiliation).localeCompare(affLabel(b.affiliation))) })
    for (const t of tables) {
      if (kind === 'premium' && !t.is_premium) continue
      if (kind === 'regular' && (t.is_premium || t.kind === 'long')) continue
      if (kind === 'long' && t.kind !== 'long') continue
      const list = stats.byTable.get(t.id) || []
      if (!showEmpty && list.length === 0) continue
      out.push({ id: t.id, title: t.kind === 'long' ? t.label : `Table ${t.id}`, table: t, capacity: t.capacity, list })
    }
    return out
      .map((c) => ({ ...c, shown: c.list.filter(match) }))
      .filter((c) => !needle || c.shown.length || c.title.toLowerCase().includes(needle))
  }, [tables, guests, stats, showEmpty, kind, needle])

  const exportCsv = () => {
    const header = ['Table', 'Seat', 'First Name', 'Last Name', 'Chinese Name', 'Affiliation', 'Job Title', 'Category', 'Pending', 'Email', 'Phone']
    const order = new Map(tables.map((t, i) => [t.id, i]))
    const rows = guests.slice().sort((a, b) => (order.get(a.table_id) ?? 999) - (order.get(b.table_id) ?? 999) || (a.seat ?? 99) - (b.seat ?? 99))
      .map((g) => [g.table_id || '', g.seat || '', g.first_name, g.last_name, g.chinese_name, g.affiliation, g.job_title, g.category, g.pending ? 'Y' : '', g.email, g.phone])
    const csv = [header, ...rows].map((r) => r.map(csvEscape).join(',')).join('\n')
    const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `cgcc-chicago-gala-seating-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="list-page">
      <div className="list-toolbar no-print">
        <input className="input" placeholder="Find a guest or company…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {[['all', 'All'], ['premium', 'Premium'], ['regular', 'Regular'], ['long', 'Long']].map(([k, l]) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show empty tables</label>
        <span className="grow" />
        <button className="btn btn-sm" onClick={exportCsv}>Export CSV</button>
        <button className="btn btn-sm" onClick={() => window.print()}>Print</button>
      </div>

      <div className="cards">
        {cards.map((c) => {
          const n = c.list.length
          const st = c.capacity == null ? 'none' : n > c.capacity ? 'over' : n === c.capacity ? 'full' : n === 0 ? 'empty' : 'partial'
          return (
            <article key={c.id} className={`card card-${st} ${c.table?.is_premium ? 'card-premium' : ''}`}>
              <header>
                <h3>{c.title}</h3>
                <span className="count">{c.capacity == null ? `${n} guests` : `${n}/${c.capacity}`}</span>
              </header>
              {c.table?.notes && <div className="card-note">{c.table.notes}</div>}
              <ul>
                {c.list.map((g) => (
                  <li key={g.id} className={needle && !match(g) ? 'dim' : needle ? 'hit' : ''} onClick={() => onEditGuest(g)}>
                    {c.capacity != null && <span className="seatno">{g.seat ?? '–'}</span>}
                    <span className="nm">
                      <span className={!g.first_name && !g.last_name ? 'tbd' : ''}>{displayName(g)}</span>
                      {g.chinese_name && <span className="cn">{g.chinese_name}</span>}
                    </span>
                    <span className="aff">{affLabel(g.affiliation)}</span>
                  </li>
                ))}
                {n === 0 && <li className="empty">No one yet</li>}
              </ul>
            </article>
          )
        })}
        {cards.length === 0 && <div className="empty">Nothing matches.</div>}
      </div>
    </div>
  )
}
