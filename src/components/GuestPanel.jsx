import { useMemo, useState } from 'react'
import { useData, displayName, affKey, affLabel, isVip, noDinner, isHeadTable } from '../lib/store.jsx'
import VipStar from './Vip.jsx'
import OwnerTag, { HeadTag } from './Owner.jsx'
import { Avatar, RoleTag, AddressTag } from './Profile.jsx'
import { startDrag, clearDrag } from '../lib/drag.js'

export default function GuestPanel({ onAddGuest, onEditGuest, onAssign }) {
  const { guests, tables, stats, updateMany } = useData()
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('all') // all | unseated | seated | nodinner
  const [category, setCategory] = useState('')
  const [vipOnly, setVipOnly] = useState(false)
  const [headOnly, setHeadOnly] = useState(false)
  const [owner, setOwner] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [collapsed, setCollapsed] = useState(() => new Set())
  const [target, setTarget] = useState('')
  const [tagAs, setTagAs] = useState('')

  const owners = useMemo(() => [...new Set(guests.map((g) => g.list_owner).filter(Boolean))].sort(), [guests])
  const categories = useMemo(
    () => [...new Set(guests.map((g) => g.category).filter(Boolean))].sort(),
    [guests],
  )

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const m = new Map()
    for (const g of guests) {
      if (filter === 'unseated' && (g.table_id || noDinner(g))) continue
      if (filter === 'nodinner' && !noDinner(g)) continue
      if (filter === 'seated' && !g.table_id) continue
      if (category && g.category !== category) continue
      if (vipOnly && !isVip(g)) continue
      if (headOnly && !isHeadTable(g)) continue
      if (owner === '__none' ? !!g.list_owner : owner && (g.list_owner || '') !== owner) continue
      if (needle) {
        const hay = [g.first_name, g.last_name, g.chinese_name, g.affiliation, g.original_company, g.list_owner, g.email, g.table_id].join(' ').toLowerCase()
        if (!hay.includes(needle)) continue
      }
      const k = affKey(g.affiliation)
      if (!m.has(k)) m.set(k, { key: k, label: affLabel(g.affiliation), items: [] })
      m.get(k).items.push(g)
    }
    const arr = [...m.values()]
    for (const grp of arr) grp.items.sort((a, b) => displayName(a).localeCompare(displayName(b)))
    // companies with someone still unseated first, then A–Z
    const hasUnseated = (grp) => (grp.items.some((g) => !g.table_id && !noDinner(g)) ? 0 : 1)
    arr.sort((a, b) => hasUnseated(a) - hasUnseated(b) || a.label.localeCompare(b.label))
    return arr
  }, [guests, q, filter, category, vipOnly, headOnly, owner])

  const toggle = (id) => setSelected((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const toggleGroup = (grp) => setSelected((s) => {
    const n = new Set(s)
    const all = grp.items.every((g) => n.has(g.id))
    grp.items.forEach((g) => (all ? n.delete(g.id) : n.add(g.id)))
    return n
  })
  const toggleCollapse = (k) => setCollapsed((s) => { const n = new Set(s); n.has(k) ? n.delete(k) : n.add(k); return n })
  const visibleIds = groups.flatMap((g) => g.items.map((x) => x.id))
  const allCollapsed = groups.length > 0 && groups.every((g) => collapsed.has(g.key))

  const dragIdsFor = (g) => (selected.has(g.id) ? [...selected] : [g.id])

  const doAssign = async (tableId) => {
    const ids = [...selected]
    const ok = await onAssign(ids, tableId)
    if (ok !== false) { setSelected(new Set()); setTarget('') }
  }

  return (
    <aside className="panel">
      <div className="panel-head">
        <div className="panel-title">
          <h2>Guests</h2>
          <button className="btn btn-primary btn-sm" onClick={onAddGuest}>+ Add guest</button>
        </div>
        <div className="panel-stats">
          <span><b>{guests.length}</b> total</span>
          <span><b>{stats.seated}</b> seated</span>
          <span className={stats.unseated ? 'warn' : ''}><b>{stats.unseated}</b> unseated</span>
          {stats.noDinner > 0 && <span title="On the guest list but not at the gala dinner"><b>{stats.noDinner}</b> no dinner</span>}
        </div>
        <input className="input" placeholder="Search name, company, table…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="seg">
          {[['unseated', 'Unseated'], ['seated', 'Seated'], ['nodinner', 'No dinner'], ['all', 'All']].map(([k, l]) => (
            <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{l}</button>
          ))}
        </div>
        <div className="filter-row">
          <select className="input input-sm" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <select className="input input-sm" value={owner} onChange={(e) => setOwner(e.target.value)} title="Whose guest list">
            <option value="">All lists</option>
            {owners.map((o) => <option key={o} value={o}>{o}'s list</option>)}
            <option value="__none">No list tag</option>
          </select>
        </div>
        <div className="row-between">
          <label className="check vip-check"><input type="checkbox" checked={vipOnly} onChange={(e) => setVipOnly(e.target.checked)} /> <span className="vip">★</span> VIPs</label>
          <label className="check" title="Guests tagged for the head (long) tables"><input type="checkbox" checked={headOnly} onChange={(e) => setHeadOnly(e.target.checked)} /> Head table</label>
          <button className="link" onClick={() => setCollapsed(allCollapsed ? new Set() : new Set(groups.map((g) => g.key)))}>
            {allCollapsed ? 'Expand all' : 'Collapse all'}
          </button>
        </div>
        <p className="hint">Drag a person or a whole company onto a table. Tick boxes to move several at once.</p>
      </div>

      <div className="panel-list">
        {groups.length === 0 && (
          <div className="empty">{guests.length ? (filter === 'unseated' ? 'Everyone is seated' : filter === 'nodinner' ? 'Everyone is attending the dinner' : 'No matches') : 'No guests yet — import the RSVP sheet or add a guest.'}</div>
        )}
        {groups.map((grp) => {
          const allSel = grp.items.every((g) => selected.has(g.id))
          const someSel = !allSel && grp.items.some((g) => selected.has(g.id))
          const unseated = grp.items.filter((g) => !g.table_id && !noDinner(g)).length
          const seatable = grp.items.filter((g) => !noDinner(g))
          const isCollapsed = collapsed.has(grp.key)
          return (
            <div key={grp.key} className="group">
              <div className="group-head" draggable
                onDragStart={(e) => startDrag(e, seatable.map((g) => g.id), `${grp.label} · ${seatable.length}`)}
                onDragEnd={clearDrag} title={seatable.length < grp.items.length ? 'Drag the group onto a table (guests not at dinner stay off the table)' : 'Drag the whole group onto a table'}>
                <span className="grip" aria-hidden>⋮⋮</span>
                <input type="checkbox" checked={allSel} ref={(el) => el && (el.indeterminate = someSel)} onChange={() => toggleGroup(grp)} aria-label={`Select ${grp.label}`} />
                <button className="group-name" onClick={() => toggleCollapse(grp.key)}>
                  <span className={`caret ${isCollapsed ? '' : 'open'}`}>▸</span>
                  {grp.label}
                </button>
                <span className="badge">{grp.items.length}{filter === 'all' && unseated ? ` · ${unseated} unseated` : ''}</span>
              </div>
              {!isCollapsed && grp.items.map((g) => (
                <div key={g.id} className={`guest ${selected.has(g.id) ? 'sel' : ''}`} draggable
                  onDragStart={(e) => { const ids = dragIdsFor(g); startDrag(e, ids, ids.length > 1 ? `${ids.length} guests` : displayName(g)) }}
                  onDragEnd={(e) => { clearDrag(); if (e.dataTransfer.dropEffect !== 'none' && selected.has(g.id)) setSelected(new Set()) }}>
                  <input type="checkbox" checked={selected.has(g.id)} onChange={() => toggle(g.id)} aria-label={`Select ${displayName(g)}`} />
                  <Avatar g={g} size={24} />
                  <button className="guest-name" onClick={() => onEditGuest(g)} title="Edit guest">
                    <span className={!g.first_name && !g.last_name ? 'tbd' : ''}>{displayName(g)}</span>
                    <VipStar g={g} />
                    {g.chinese_name && <span className="cn">{g.chinese_name}</span>}
                    {g.original_company && <span className="orig" title="Original company">{g.original_company}</span>}
                    <OwnerTag owner={g.list_owner} />
                    <HeadTag g={g} />
                    <RoleTag g={g} />
                    <AddressTag g={g} />
                    {g.pending && <span className="pill pill-pending" title="Pending confirmation">pending</span>}
                  </button>
                  {g.table_id ? <span className="chip">{g.table_id}</span>
                    : noDinner(g) ? <span className="pill pill-nodinner" title="On the guest list, not at the gala dinner">no dinner</span>
                    : <span className="chip chip-none">—</span>}
                </div>
              ))}
            </div>
          )
        })}
      </div>

      {selected.size > 0 && (
        <div className="selbar">
          <div className="selbar-top">
            <b>{selected.size} selected</b>
            <button className="link" onClick={() => setSelected(new Set(visibleIds))}>Select all shown</button>
            <button className="link" onClick={() => setSelected(new Set())}>Clear</button>
          </div>
          <div className="selbar-actions">
            <select className="input input-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">Move to table…</option>
              {tables.map((t) => {
                const left = t.capacity - (stats.byTable.get(t.id)?.length || 0)
                return <option key={t.id} value={t.id}>{t.id} — {left} left</option>
              })}
            </select>
            <button className="btn btn-primary btn-sm" disabled={!target} onClick={() => doAssign(target)}>Assign</button>
            <button className="btn btn-sm" onClick={() => doAssign(null)}>Unseat</button>
          </div>
          <div className="selbar-actions">
            <select className="input input-sm" value={tagAs} onChange={(e) => setTagAs(e.target.value)} title="Tag the selected guests">
              <option value="">Tag…</option>
              <optgroup label="Guest list">
                {[...new Set(['Jie', 'Ray', ...owners])].map((o) => <option key={o} value={o}>{o}'s list</option>)}
                <option value="__clear">Remove list tag</option>
              </optgroup>
              <optgroup label="Head table">
                <option value="__head">Head table</option>
                <option value="__nohead">Remove head-table tag</option>
              </optgroup>
            </select>
            <button className="btn btn-sm" disabled={!tagAs} onClick={async () => {
              const patch = tagAs === '__head' ? { head_table: true } : tagAs === '__nohead' ? { head_table: false }
                : { list_owner: tagAs === '__clear' ? null : tagAs }
              await updateMany([...selected].map((id) => ({ id, ...patch })))
              setTagAs(''); setSelected(new Set())
            }}>Apply tag</button>
          </div>
        </div>
      )}
    </aside>
  )
}
