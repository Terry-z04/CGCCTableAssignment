import { useState } from 'react'
import { ROUND_TABLES, LONG_TABLES, FIXTURES, VIEWBOX, ROOM } from '../lib/layout.js'
import { useData } from '../lib/store.jsx'
import { getDragIds, clearDrag } from '../lib/drag.js'

const R = 36 // round table radius
const SEAT_R = 50

function status(count, cap) {
  if (count > cap) return 'over'
  if (count === cap && cap > 0) return 'full'
  if (count === 0) return 'empty'
  return 'partial'
}

function useDrop(tableId, onDropIds) {
  const [over, setOver] = useState(false)
  return {
    over,
    handlers: {
      onDragOver: (e) => { if (getDragIds()) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (!over) setOver(true) } },
      onDragLeave: () => setOver(false),
      onDrop: (e) => {
        e.preventDefault()
        setOver(false)
        const ids = getDragIds()
        clearDrag()
        if (ids?.length) onDropIds(tableId, ids)
      },
    },
  }
}

function RoundTable({ t, table, guests, onOpen, onDropIds, selected }) {
  const cap = table?.capacity ?? 12
  const count = guests.length
  const st = status(count, cap)
  const { over, handlers } = useDrop(t.id, onDropIds)
  const left = cap - count
  const seatsDrawn = Math.max(cap, count)
  const taken = new Set(guests.map((g) => g.seat).filter((s) => s && s <= cap))
  let extra = count - taken.size // guests without a numbered seat
  const dots = []
  for (let i = 0; i < seatsDrawn; i++) {
    const a = (i / seatsDrawn) * Math.PI * 2 - Math.PI / 2
    let on = i >= cap || taken.has(i + 1)
    if (!on && extra > 0 && i < cap) { on = true; extra-- }
    dots.push(
      <circle key={i} cx={Math.cos(a) * SEAT_R} cy={Math.sin(a) * SEAT_R} r={6.5}
        className={`seat ${on ? 'seat-on' : ''} ${i >= cap ? 'seat-over' : ''}`} />,
    )
  }
  return (
    <g transform={`translate(${t.x},${t.y})`} className={`tbl tbl-${st} ${table?.is_premium ? 'tbl-premium' : ''} ${over ? 'tbl-drop' : ''} ${selected ? 'tbl-selected' : ''}`}
      onClick={() => onOpen(t.id)} {...handlers} role="button" aria-label={`Table ${t.id}, ${count} of ${cap} seated`}>
      <circle r={SEAT_R + 14} className="tbl-hit" />
      {dots}
      <circle r={R} className="tbl-top" />
      <text className="tbl-label" y={-4}>{t.id}</text>
      <text className="tbl-sub" y={17}>{left >= 0 ? `${left} left` : `${-left} over`}</text>
    </g>
  )
}

function LongTable({ t, table, guests, onOpen, onDropIds, selected }) {
  const cap = table?.capacity ?? 20
  const count = guests.length
  const st = status(count, cap)
  const { over, handlers } = useDrop(t.id, onDropIds)
  const perSide = Math.ceil(cap / 2)
  const taken = new Set(guests.map((g) => g.seat).filter(Boolean))
  const unnumbered = guests.filter((g) => !g.seat).length
  let extra = unnumbered
  const dots = []
  for (let i = 0; i < cap; i++) {
    const side = i < perSide ? -1 : 1
    const k = i % perSide
    const y = -t.h / 2 + 14 + (k * (t.h - 28)) / Math.max(perSide - 1, 1)
    let on = taken.has(i + 1)
    if (!on && extra > 0) { on = true; extra-- }
    dots.push(<circle key={i} cx={side * (t.w / 2 + 10)} cy={y} r={6} className={`seat ${on ? 'seat-on' : ''}`} />)
  }
  const left = cap - count
  return (
    <g transform={`translate(${t.x},${t.y})`} className={`tbl tbl-${st} ${over ? 'tbl-drop' : ''} ${selected ? 'tbl-selected' : ''}`}
      onClick={() => onOpen(t.id)} {...handlers} role="button" aria-label={`${t.id}, ${count} of ${cap} seated`}>
      <rect x={-t.w / 2 - 22} y={-t.h / 2 - 10} width={t.w + 44} height={t.h + 20} className="tbl-hit" />
      {dots}
      <rect x={-t.w / 2} y={-t.h / 2} width={t.w} height={t.h} rx={6} className="tbl-top" />
      <text className="tbl-label" y={-10}>{t.id}</text>
      <text className="tbl-sub" y={8}>{count}/{cap}</text>
      <text className="tbl-sub" y={24}>{left >= 0 ? `${left} left` : `${-left} over`}</text>
    </g>
  )
}

export default function FloorPlan({ onOpenTable, onDropIds, selectedTable }) {
  const { tableById, stats } = useData()
  return (
    <svg className="floorplan" viewBox={`${VIEWBOX.x} ${VIEWBOX.y} ${VIEWBOX.w} ${VIEWBOX.h}`} preserveAspectRatio="xMidYMid meet">
      <rect x={ROOM.x} y={ROOM.y} width={ROOM.w} height={ROOM.h} rx={18} className="room" />
      {FIXTURES.map((f, i) => (
        <g key={i} transform={`translate(${f.x},${f.y})`} className={`fixture fx-${f.kind}`}>
          <rect x={-f.w / 2} y={-f.h / 2} width={f.w} height={f.h} rx={6} />
          <text y={4}>{f.label}</text>
        </g>
      ))}
      {ROUND_TABLES.map((t) => (
        <RoundTable key={t.id} t={t} table={tableById.get(t.id)} guests={stats.byTable.get(t.id) || []}
          onOpen={onOpenTable} onDropIds={onDropIds} selected={selectedTable === t.id} />
      ))}
      {LONG_TABLES.map((t) => (
        <LongTable key={t.id} t={t} table={tableById.get(t.id)} guests={stats.byTable.get(t.id) || []}
          onOpen={onOpenTable} onDropIds={onDropIds} selected={selectedTable === t.id} />
      ))}
    </svg>
  )
}
