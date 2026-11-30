import { useEffect, useRef, useState } from 'react'
import { useClickOutside } from '../lib/useDismiss.js'
import { useData, displayName, affLabel } from '../lib/store.jsx'
import { startDrag, clearDrag, getDragIds } from '../lib/drag.js'

export default function TableDrawer({ tableId, onClose, onEditGuest, onDropIds }) {
  const { tableById, stats, assign, updateTable } = useData()
  const table = tableById.get(tableId)
  const list = stats.byTable.get(tableId) || []
  const [cap, setCap] = useState(table?.capacity ?? 12)
  const [notes, setNotes] = useState(table?.notes ?? '')
  const [over, setOver] = useState(false)
  const ref = useRef(null)
  // Click anywhere else (or Escape) closes the drawer. Clicking another table switches to it,
  // and the guest list stays usable so people can be dragged into this table.
  useClickOutside(ref, onClose, ['.tbl', '.panel'])

  useEffect(() => { setCap(table?.capacity ?? 12); setNotes(table?.notes ?? '') }, [table?.capacity, table?.notes, tableId])

  if (!table) return null
  const left = table.capacity - list.length
  const companies = [...new Set(list.map((g) => affLabel(g.affiliation)))]

  return (
    <div ref={ref} className={`drawer ${over ? 'drawer-drop' : ''}`}
      onDragOver={(e) => { if (getDragIds()) { e.preventDefault(); setOver(true) } }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); const ids = getDragIds(); clearDrag(); if (ids) onDropIds(tableId, ids) }}>
      <div className="drawer-head">
        <div>
          <div className="eyebrow">{table.kind === 'long' ? 'Long table' : table.is_premium ? 'Premium table' : 'Round table'}</div>
          <h3>{table.kind === 'long' ? table.label : `Table ${table.id}`}</h3>
          <div className={`meta ${left < 0 ? 'bad' : ''}`}>{list.length} / {table.capacity} seated · {left >= 0 ? `${left} open` : `${-left} over capacity`}</div>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
      </div>

      {companies.length > 0 && <div className="companies">{companies.map((c) => <span key={c} className="pill">{c}</span>)}</div>}

      <ol className="seat-list">
        {list.map((g) => (
          <li key={g.id} draggable onDragStart={(e) => startDrag(e, [g.id], displayName(g))} onDragEnd={clearDrag}>
            <span className="seatno">{g.seat ?? '–'}</span>
            <button className="guest-name" onClick={() => onEditGuest(g)}>
              <span className={!g.first_name && !g.last_name ? 'tbd' : ''}>{displayName(g)}</span>
              {g.chinese_name && <span className="cn">{g.chinese_name}</span>}
              <span className="sub">{affLabel(g.affiliation)}{g.category ? ` · ${g.category}` : ''}{g.pending ? ' · pending' : ''}</span>
            </button>
            <button className="icon-btn sm" title="Remove from table" onClick={() => assign([g.id], null)}>↩</button>
          </li>
        ))}
        {list.length === 0 && <li className="empty">Empty — drag guests here or onto the table.</li>}
      </ol>

      <div className="drawer-foot">
        <label className="field-inline">Seats
          <input className="input input-sm" type="number" min={0} max={40} value={cap} onChange={(e) => setCap(e.target.value)}
            onBlur={() => { const n = parseInt(cap, 10); if (Number.isFinite(n) && n !== table.capacity) updateTable(tableId, { capacity: n }) }} />
        </label>
        <input className="input input-sm grow" placeholder="Table notes (e.g. reserved for VIP)" value={notes || ''} onChange={(e) => setNotes(e.target.value)}
          onBlur={() => { if ((notes || '') !== (table.notes || '')) updateTable(tableId, { notes: notes || null }) }} />
        {list.length > 0 && (
          <button className="btn btn-sm btn-danger-ghost" onClick={() => { if (confirm(`Unseat all ${list.length} guests at ${tableId}?`)) assign(list.map((g) => g.id), null) }}>Clear table</button>
        )}
      </div>
    </div>
  )
}
