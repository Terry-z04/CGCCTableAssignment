import { useMemo, useState } from 'react'
import { tableTitle } from '../lib/layout.js'
import { useData, displayName, affLabel, companyLine, isVip } from '../lib/store.jsx'
import VipStar from '../components/Vip.jsx'
import OwnerTag, { HeadTag } from '../components/Owner.jsx'
import { Avatar, RoleTag, AddressTag } from '../components/Profile.jsx'
import { downloadSeatingCsv } from '../lib/csv.js'
import { downloadSeatingExcel } from '../lib/excel.js'

export default function ListPage({ onEditGuest }) {
  const { tables, guests, stats, profiles } = useData()
  const [q, setQ] = useState('')
  const [showEmpty, setShowEmpty] = useState(false)
  const [kind, setKind] = useState('all') // all | premium | regular | long

  const needle = q.trim().toLowerCase()
  const match = (g) => !needle || [g.first_name, g.last_name, g.chinese_name, g.affiliation, g.original_company, g.list_owner, g.category].join(' ').toLowerCase().includes(needle)

  const cards = useMemo(() => {
    const out = []
    const unseated = guests.filter((g) => !g.table_id && g.attending_dinner !== false)
    const offDinner = guests.filter((g) => !g.table_id && g.attending_dinner === false)
    for (const t of tables) {
      if (kind === 'premium' && !t.is_premium) continue
      if (kind === 'regular' && (t.is_premium || t.kind === 'long')) continue
      if (kind === 'long' && t.kind !== 'long') continue
      const list = stats.byTable.get(t.id) || []
      if (!showEmpty && list.length === 0) continue
      out.push({ id: t.id, title: tableTitle(t), table: t, capacity: t.capacity, isHead: t.kind === 'long' || /^L/.test(t.id), list })
    }
    // Head tables come first, then the unseated pile, then everything else.
    if (unseated.length && (kind === 'all')) out.splice(out.filter((c) => c.isHead).length, 0, { id: '__none', title: 'Unseated', capacity: null, list: unseated.sort((a, b) => affLabel(a.affiliation).localeCompare(affLabel(b.affiliation))) })
    if (offDinner.length && kind === 'all') out.push({ id: '__nodinner', title: 'Not attending dinner', capacity: null, nodinner: true, list: offDinner.sort((a, b) => affLabel(a.affiliation).localeCompare(affLabel(b.affiliation))) })
    return out
      .map((c) => ({ ...c, shown: c.list.filter(match) }))
      .filter((c) => !needle || c.shown.length || c.title.toLowerCase().includes(needle))
  }, [tables, guests, stats, showEmpty, kind, needle])

  const exportCsv = () => downloadSeatingCsv(guests, tables)

  return (
    <div className="list-page">
      <div className="list-toolbar no-print">
        <input className="input" placeholder="Find a guest or company…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {[['all', 'All'], ['premium', 'Premium'], ['regular', 'Regular'], ['long', 'Head']].map(([k, l]) => (
            <button key={k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        <label className="check"><input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} /> Show empty tables</label>
        <span className="grow" />
        <button className="btn btn-sm btn-primary" onClick={() => downloadSeatingExcel(guests, tables, undefined, profiles).catch((e) => alert(e.message))}>Download Excel</button>
        <button className="btn btn-sm" onClick={exportCsv}>CSV</button>
        <button className="btn btn-sm" onClick={() => window.print()}>Print</button>
      </div>

      <div className="cards">
        {cards.map((c) => {
          const n = c.list.length
          const st = c.capacity == null ? 'none' : n > c.capacity ? 'over' : n === c.capacity ? 'full' : n === 0 ? 'empty' : 'partial'
          return (
            <article key={c.id} className={`card card-${st} ${c.isHead ? 'card-head' : ''} ${c.table?.is_premium ? 'card-premium' : ''} ${c.nodinner ? 'card-nodinner' : ''}`}>
              <header>
                <h3>{c.title}</h3>
                <span className="count">
                  {c.list.some(isVip) && <span className="vip-count" title="VIPs at this table">★ {c.list.filter(isVip).length}</span>}
                  {c.capacity == null ? `${n} guests` : `${n}/${c.capacity}`}
                </span>
              </header>
              {c.table?.notes && <div className="card-note">{c.table.notes}</div>}
              <ul>
                {c.list.map((g) => (
                  <li key={g.id} className={needle && !match(g) ? 'dim' : needle ? 'hit' : ''} onClick={() => onEditGuest(g)}>
                    {c.capacity != null && <span className="seatno">{g.seat ?? '–'}</span>}
                    <Avatar g={g} size={c.isHead ? 40 : 28} always={c.isHead} />
                    <span className="nm">
                      <span className={!g.first_name && !g.last_name ? 'tbd' : ''}>{displayName(g)}</span>
                      <VipStar g={g} />
                      {g.chinese_name && <span className="cn">{g.chinese_name}</span>}
                      <OwnerTag owner={g.list_owner} />
                      <HeadTag g={g} />
                      <RoleTag g={g} />
                      <AddressTag g={g} />
                    </span>
                    <span className="aff">{companyLine(g)}</span>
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
