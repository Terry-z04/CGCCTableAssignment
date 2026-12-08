import { useEffect, useRef, useState } from 'react'
import { useClickOutside } from '../lib/useDismiss.js'
import { tableTitle } from '../lib/layout.js'
import { useData, displayName, affLabel, companyLine, isVip } from '../lib/store.jsx'
import VipStar from './Vip.jsx'
import OwnerTag, { HeadTag } from './Owner.jsx'
import { Avatar, RoleTag, AddressTag } from './Profile.jsx'
import { startDrag, clearDrag, getDragIds } from '../lib/drag.js'

export default function TableDrawer({ tableId, onClose, onEditGuest, onDropIds, onMoveTable }) {
  const { tables, tableById, stats, assign, updateTable } = useData()
  const table = tableById.get(tableId)
  const list = stats.byTable.get(tableId) || []
  const [cap, setCap] = useState(table?.capacity ?? 12)
  const [notes, setNotes] = useState(table?.notes ?? '')
  const [over, setOver] = useState(false)
  const ref = useRef(null)
  const [sel, setSel] = useState(() => new Set())
  const [target, setTarget] = useState('')
  useEffect(() => { setSel(new Set()); setTarget('') }, [tableId])
  // Click anywhere else (or Escape) closes the drawer. Clicking another table switches to it,
  // and the guest list stays usable so people can be dragged into this table.
  useClickOutside(ref, onClose, ['.tbl', '.panel'])

  useEffect(() => { setCap(table?.capacity ?? 12); setNotes(table?.notes ?? '') }, [table?.capacity, table?.notes, tableId])

  if (!table) return null
  const left = table.capacity - list.length
  const isHeadTbl = table.kind === 'long' || /^L/.test(table.id)
  const companies = [...new Set(list.map((g) => affLabel(g.affiliation)))]
  const vips = list.filter(isVip).length
  const ids = list.map((g) => g.id)
  const selIds = ids.filter((id) => sel.has(id)) // ignore anyone who has since left this table
  const allSel = list.length > 0 && selIds.length === list.length
  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n })
  const dragIdsFor = (g) => (sel.has(g.id) && selIds.length > 1 ? selIds : [g.id])
  const moveSelected = async () => {
    if (!target || !selIds.length) return
    const ok = await onDropIds(target, selIds)
    if (ok !== false) { setSel(new Set()); setTarget('') }
  }

  return (
    <div ref={ref} className={`drawer ${over ? 'drawer-drop' : ''}`}
      onDragOver={(e) => { if (getDragIds()) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const d = getDragIds(); clearDrag(); if (d) onDropIds(tableId, d) }}>
      <div className="drawer-head">
        <div>
          <div className="eyebrow">{table.kind === 'long' ? 'Head table' : table.is_premium ? 'Premium table' : 'Round table'}</div>
          <h3>{tableTitle(table)}</h3>
          <div className={`meta ${left < 0 ? 'bad' : ''}`}>
            {list.length} / {table.capacity} seated · {left >= 0 ? `${left} open` : `${-left} over capacity`}
            {vips > 0 && <> · <span className="vip">★</span> {vips} VIP{vips > 1 ? 's' : ''}</>}
          </div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
      </div>

      {list.length > 0 && (
        <div className="drawer-tools">
          <span className="drag-table" draggable title="Drag onto another table to move everyone"
            onDragStart={(e) => startDrag(e, ids, `Table ${tableId} · ${ids.length} guests`)} onDragEnd={clearDrag}>
            ⋮⋮ Drag whole table
          </span>
          <label className="check"><input type="checkbox" checked={allSel} ref={(el) => el && (el.indeterminate = selIds.length > 0 && !allSel)}
            onChange={() => setSel(allSel ? new Set() : new Set(ids))} /> Select all</label>
        </div>
      )}

      {companies.length > 0 && <div className="companies">{companies.map((c) => <span key={c} className="pill">{c}</span>)}</div>}

      <ol className="seat-list">
        {list.map((g) => (
          <li key={g.id} className={sel.has(g.id) ? 'sel' : ''} draggable
            onDragStart={(e) => { const d = dragIdsFor(g); startDrag(e, d, d.length > 1 ? `${d.length} guests` : displayName(g)) }}
            onDragEnd={(e) => { clearDrag(); if (e.dataTransfer.dropEffect !== 'none' && sel.has(g.id)) setSel(new Set()) }}>
            <input type="checkbox" checked={sel.has(g.id)} onChange={() => toggle(g.id)} aria-label={`Select ${displayName(g)}`} />
            <span className="seatno">{g.seat ?? '–'}</span>
            <Avatar g={g} size={34} always={isHeadTbl} />
            <button className="guest-name" onClick={() => onEditGuest(g)}>
              <span className={!g.first_name && !g.last_name ? 'tbd' : ''}>{displayName(g)}</span>
              <VipStar g={g} />
              {g.chinese_name && <span className="cn">{g.chinese_name}</span>}
              <OwnerTag owner={g.list_owner} />
              <HeadTag g={g} />
              <RoleTag g={g} />
              <AddressTag g={g} />
              <span className="sub">{companyLine(g)}{g.category ? ` · ${g.category}` : ''}{g.pending ? ' · pending' : ''}</span>
            </button>
            <button className="icon-btn sm" title="Remove from table" onClick={() => assign([g.id], null)}>↩</button>
          </li>
        ))}
        {list.length === 0 && <li className="empty">Empty — drag guests here or onto the table.</li>}
      </ol>

      {selIds.length > 0 && (
        <div className="drawer-move">
          <b>{selIds.length} selected</b>
          <select className="input input-sm" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Move to table…</option>
            {tables.filter((t) => t.id !== tableId).map((t) => {
              const n = (stats.byTable.get(t.id) || []).length
              return <option key={t.id} value={t.id}>{t.id} — {t.capacity - n} open</option>
            })}
          </select>
          <button className="btn btn-sm btn-primary" disabled={!target} onClick={moveSelected}>Move</button>
          <button className="btn btn-sm" onClick={() => { assign(selIds, null); setSel(new Set()) }}>Unseat</button>
        </div>
      )}

      <div className="drawer-foot">
        <label className="field-inline">Seats
          <input className="input input-sm" type="number" min={0} max={40} value={cap} onChange={(e) => setCap(e.target.value)}
            onBlur={() => { const n = parseInt(cap, 10); if (Number.isFinite(n) && n !== table.capacity) updateTable(tableId, { capacity: n }) }} />
        </label>
        <input className="input input-sm grow" placeholder="Table notes (e.g. reserved for VIP)" value={notes || ''} onChange={(e) => setNotes(e.target.value)}
          onBlur={() => { if ((notes || '') !== (table.notes || '')) updateTable(tableId, { notes: notes || null }) }} />
        {list.length > 0 && (
          <button className="btn btn-sm btn-danger-ghost" onClick={() => { if (confirm(`Unseat all ${list.length} guests at ${tableId}?`)) assign(ids, null) }}>Clear table</button>
        )}
      </div>
    </div>
  )
}
