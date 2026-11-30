import { useState } from 'react'
import FloorPlan from '../components/FloorPlan.jsx'
import GuestPanel from '../components/GuestPanel.jsx'
import TableDrawer from '../components/TableDrawer.jsx'
import { useData } from '../lib/store.jsx'

export default function PlanPage({ onAddGuest, onEditGuest }) {
  const { tables, stats, guests, assign, tableById } = useData()
  const [openTable, setOpenTable] = useState(null)

  /** Assign with a capacity check. Returns false if the user cancelled. */
  const assignWithCheck = async (ids, tableId) => {
    if (tableId) {
      const t = tableById.get(tableId)
      const already = new Set((stats.byTable.get(tableId) || []).map((g) => g.id))
      const incoming = ids.filter((id) => !already.has(id)).length
      const left = t.capacity - already.size
      if (incoming > left) {
        const ok = confirm(`${tableId} has ${Math.max(left, 0)} open seat${left === 1 ? '' : 's'} but you're moving ${incoming} guest${incoming === 1 ? '' : 's'}.\n\nSeat them anyway (table will be over capacity)?`)
        if (!ok) return false
      }
    }
    await assign(ids, tableId)
    return true
  }

  const totalCap = stats.capacity
  const open = totalCap - stats.seated
  const fullTables = tables.filter((t) => (stats.byTable.get(t.id)?.length || 0) >= t.capacity).length

  return (
    <div className="plan-layout">
      <GuestPanel onAddGuest={onAddGuest} onEditGuest={onEditGuest} onAssign={assignWithCheck} />
      <section className="plan-main">
        <div className="plan-toolbar">
          <div className="kpis">
            <div><span>{stats.seated}</span>seated</div>
            <div><span>{open}</span>open seats</div>
            <div><span>{fullTables}/{tables.length}</span>tables full</div>
            <div><span>{guests.length - stats.seated}</span>unseated</div>
          </div>
          <div className="legend">
            <span><i className="lg lg-empty" />Empty</span>
            <span><i className="lg lg-partial" />Has seats</span>
            <span><i className="lg lg-full" />Full</span>
            <span><i className="lg lg-over" />Over</span>
            <span><i className="lg lg-premium" />Premium (P1–P14)</span>
          </div>
        </div>
        <div className="plan-canvas">
          <FloorPlan onOpenTable={setOpenTable} onDropIds={(t, ids) => assignWithCheck(ids, t)} selectedTable={openTable} />
          <div className="back-label">Back of room · Press &amp; AV risers</div>
        </div>
        {openTable && (
          <TableDrawer tableId={openTable} onClose={() => setOpenTable(null)} onEditGuest={onEditGuest}
            onDropIds={(t, ids) => assignWithCheck(ids, t)} />
        )}
      </section>
    </div>
  )
}
