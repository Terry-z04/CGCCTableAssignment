import { useCallback, useRef, useState } from 'react'
import FloorPlan from '../components/FloorPlan.jsx'
import GuestPanel from '../components/GuestPanel.jsx'
import TableDrawer from '../components/TableDrawer.jsx'
import { useData } from '../lib/store.jsx'
import MoveTableDialog from '../components/MoveTableDialog.jsx'

const PANEL_DEFAULT = 340
const PANEL_MIN = 260
const panelMax = () => Math.max(PANEL_MIN, Math.min(760, Math.round(window.innerWidth * 0.6)))
const clampPanel = (w) => Math.min(panelMax(), Math.max(PANEL_MIN, Math.round(w)))
function savedPanelWidth() {
  try { const w = Number(localStorage.getItem('cgcc.panelWidth')); return w ? clampPanel(w) : PANEL_DEFAULT } catch { return PANEL_DEFAULT }
}

/** Drag the guest panel's right edge to resize it (double-click resets; arrow keys also work). */
function usePanelResize() {
  const [width, setWidth] = useState(savedPanelWidth)
  const [dragging, setDragging] = useState(false)
  const start = useRef(null)
  const save = (w) => { try { localStorage.setItem('cgcc.panelWidth', String(w)) } catch { /* private mode */ } }
  const onPointerDown = useCallback((e) => {
    if (e.button !== 0) return
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    start.current = { x: e.clientX, w: width }
    setDragging(true)
  }, [width])
  const onPointerMove = useCallback((e) => {
    if (!start.current) return
    setWidth(clampPanel(start.current.w + e.clientX - start.current.x))
  }, [])
  const onPointerUp = useCallback(() => {
    if (!start.current) return
    start.current = null
    setDragging(false)
    setWidth((w) => { save(w); return w })
  }, [])
  const reset = () => { setWidth(PANEL_DEFAULT); save(PANEL_DEFAULT) }
  const onKeyDown = (e) => {
    const step = e.shiftKey ? 60 : 20
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      setWidth((w) => { const n = clampPanel(w + (e.key === 'ArrowRight' ? step : -step)); save(n); return n })
    }
  }
  const handle = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onDoubleClick: reset, onKeyDown }
  return { width, dragging, handle }
}

export default function PlanPage({ onAddGuest, onEditGuest }) {
  const panel = usePanelResize()
  const { tables, stats, guests, assign, assignMany, updateMany, tableById } = useData()
  const [openTable, setOpenTable] = useState(null)
  const [tableMove, setTableMove] = useState(null) // { from, to }

  /** Assign with a capacity check. Returns false if the user cancelled. */
  const assignWithCheck = async (ids, tableId) => {
    let extra = []
    if (tableId) {
      const off = guests.filter((g) => ids.includes(g.id) && g.attending_dinner === false)
      if (off.length) {
        const names = off.slice(0, 4).map((g) => [g.first_name, g.last_name].filter(Boolean).join(' ') || 'TBD').join(', ') + (off.length > 4 ? '…' : '')
        if (!confirm(`${names} ${off.length === 1 ? 'is' : 'are'} marked as not attending the dinner.\n\nSeat ${off.length === 1 ? 'them' : 'them all'} at ${tableId} and mark as attending?`)) return false
        extra = off.map((g) => g.id)
      }
      const t = tableById.get(tableId)
      const already = new Set((stats.byTable.get(tableId) || []).map((g) => g.id))
      const incoming = ids.filter((id) => !already.has(id)).length
      const left = t.capacity - already.size
      if (incoming > left) {
        const ok = confirm(`${tableId} has ${Math.max(left, 0)} open seat${left === 1 ? '' : 's'} but you're moving ${incoming} guest${incoming === 1 ? '' : 's'}.\n\nSeat them anyway (table will be over capacity)?`)
        if (!ok) return false
      }
    }
    if (extra.length) await updateMany(extra.map((id) => ({ id, attending_dinner: true })))
    await assign(ids, tableId)
    return true
  }

  /** Move everyone at table `from` to table `to` (swap / merge choice when `to` is occupied). */
  const moveTable = async (from, to) => {
    const fromList = stats.byTable.get(from) || []
    const toList = stats.byTable.get(to) || []
    if (!fromList.length || from === to) return false
    if (toList.length) { setTableMove({ from, to }); return true }
    const cap = tableById.get(to).capacity
    if (fromList.length > cap && !confirm(`${to} has ${cap} seats but ${from} has ${fromList.length} guests.\n\nMove them anyway (table will be over capacity)?`)) return false
    await assignMany(fromList.map((g) => ({ id: g.id, tableId: to, seat: g.seat })))
    return true
  }

  /** Drops from the guest list or a table panel. A whole table's guests dropped elsewhere = table move. */
  const handleDrop = async (to, ids) => {
    const g0 = guests.find((g) => g.id === ids[0])
    const from = g0?.table_id
    if (from && from !== to) {
      const fromIds = (stats.byTable.get(from) || []).map((g) => g.id)
      if (fromIds.length === ids.length && ids.every((id) => fromIds.includes(id))) return moveTable(from, to)
    }
    return assignWithCheck(ids, to)
  }

  const totalCap = stats.capacity
  const open = totalCap - stats.seated
  const fullTables = tables.filter((t) => (stats.byTable.get(t.id)?.length || 0) >= t.capacity).length

  return (
    <div className={`plan-layout ${panel.dragging ? 'resizing' : ''}`} style={{ '--panel-w': `${panel.width}px` }}>
      <GuestPanel onAddGuest={onAddGuest} onEditGuest={onEditGuest} onAssign={assignWithCheck} />
      <div className="panel-resizer" role="separator" aria-orientation="vertical" aria-label="Resize guest panel"
        aria-valuenow={panel.width} tabIndex={0} title="Drag to resize · double-click to reset" {...panel.handle} />
      <section className="plan-main">
        <div className="plan-toolbar">
          <div className="kpis">
            <div><span>{stats.seated}</span>seated</div>
            <div><span>{open}</span>open seats</div>
            <div><span>{fullTables}/{tables.length}</span>tables full</div>
            <div><span>{stats.unseated}</span>unseated</div>
            {stats.noDinner > 0 && <div><span>{stats.noDinner}</span>not at dinner</div>}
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
          <FloorPlan onOpenTable={setOpenTable} onDropIds={handleDrop} onMoveTable={moveTable} selectedTable={openTable} />
          <div className="back-label">Back of room · Press &amp; AV risers</div>
        </div>
        {tableMove && (() => {
          const fromList = stats.byTable.get(tableMove.from) || []
          const toList = stats.byTable.get(tableMove.to) || []
          return (
            <MoveTableDialog from={tableMove.from} to={tableMove.to} fromList={fromList} toList={toList}
              fromCap={tableById.get(tableMove.from).capacity} toCap={tableById.get(tableMove.to).capacity}
              onClose={() => setTableMove(null)}
              onSwap={async () => {
                setTableMove(null)
                await assignMany([
                  ...fromList.map((g) => ({ id: g.id, tableId: tableMove.to, seat: g.seat })),
                  ...toList.map((g) => ({ id: g.id, tableId: tableMove.from, seat: g.seat })),
                ])
              }}
              onMerge={async () => {
                setTableMove(null)
                await assignMany(fromList.map((g) => ({ id: g.id, tableId: tableMove.to })))
              }} />
          )
        })()}
        {openTable && (
          <TableDrawer tableId={openTable} onClose={() => setOpenTable(null)} onEditGuest={onEditGuest}
            onDropIds={handleDrop} />
        )}
      </section>
    </div>
  )
}
