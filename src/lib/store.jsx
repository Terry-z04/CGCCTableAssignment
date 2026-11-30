import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { backend } from './backend.js'
import { tableSortKey } from './layout.js'

export const displayName = (g) => {
  const n = [g.first_name, g.last_name].filter(Boolean).join(' ').trim()
  return n || 'TBD'
}
export const isPlaceholder = (g) => !g.first_name && !g.last_name
export const affKey = (s) => (s || '').trim().toLowerCase()
export const affLabel = (s) => (s && s.trim()) || 'No affiliation'

/** Lowest free seat number at a table, given seats already taken. */
function nextFreeSeat(taken, capacity) {
  for (let s = 1; s <= capacity; s++) if (!taken.has(s)) return s
  return null
}

/** Occupancy helper shared by assignment + import apply. */
export function makeOccupancy(guests, tables) {
  const cap = new Map(tables.map((t) => [t.id, t.capacity]))
  const taken = new Map()
  const where = new Map()
  for (const g of guests) {
    where.set(g.id, { table_id: g.table_id, seat: g.seat })
    if (!g.table_id) continue
    if (!taken.has(g.table_id)) taken.set(g.table_id, new Set())
    if (g.seat) taken.get(g.table_id).add(g.seat)
  }
  return {
    /** Move guest (id may be a temp key for new guests) to tableId; returns {table_id, seat}. */
    place(id, tableId, wantSeat) {
      const prev = where.get(id)
      if (prev?.table_id && prev.seat) taken.get(prev.table_id)?.delete(prev.seat)
      if (!tableId) {
        where.set(id, { table_id: null, seat: null })
        return { table_id: null, seat: null }
      }
      if (!taken.has(tableId)) taken.set(tableId, new Set())
      const set = taken.get(tableId)
      const capacity = cap.get(tableId) ?? 12
      let seat = null
      if (prev?.table_id === tableId && prev.seat && !set.has(prev.seat)) seat = prev.seat
      else if (wantSeat && wantSeat <= capacity && !set.has(wantSeat)) seat = wantSeat
      else seat = nextFreeSeat(set, capacity)
      if (seat) set.add(seat)
      where.set(id, { table_id: tableId, seat })
      return { table_id: tableId, seat }
    },
  }
}

const Ctx = createContext(null)

export function DataProvider({ children }) {
  const [tables, setTables] = useState([])
  const [guests, setGuests] = useState([])
  const [batches, setBatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const reloadTimer = useRef(null)

  const reload = useCallback(async () => {
    try {
      const d = await backend.load()
      setTables(d.tables.slice().sort((a, b) => tableSortKey(a) - tableSortKey(b)))
      setGuests(d.guests)
      setBatches(d.batches)
      setError(null)
    } catch (e) {
      setError(e.message || String(e))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    reload()
    const unsub = backend.subscribe(() => {
      clearTimeout(reloadTimer.current)
      reloadTimer.current = setTimeout(reload, 250)
    })
    return () => { clearTimeout(reloadTimer.current); unsub() }
  }, [reload])

  const run = useCallback(async (fn) => {
    try { await fn() } catch (e) { alert('Save failed: ' + (e.message || e)); }
    await reload()
  }, [reload])

  const tableById = useMemo(() => new Map(tables.map((t) => [t.id, t])), [tables])

  const stats = useMemo(() => {
    const byTable = new Map(tables.map((t) => [t.id, []]))
    for (const g of guests) if (g.table_id && byTable.has(g.table_id)) byTable.get(g.table_id).push(g)
    for (const list of byTable.values()) list.sort((a, b) => (a.seat ?? 99) - (b.seat ?? 99) || displayName(a).localeCompare(displayName(b)))
    const seated = guests.filter((g) => g.table_id).length
    const capacity = tables.reduce((s, t) => s + t.capacity, 0)
    return { byTable, seated, unseated: guests.length - seated, capacity }
  }, [guests, tables])

  /** Assign (or unassign with tableId=null) a set of guests. */
  const assign = useCallback((ids, tableId) => {
    const occ = makeOccupancy(guests, tables)
    const patches = []
    for (const id of ids) {
      const g = guests.find((x) => x.id === id)
      if (!g || (g.table_id === tableId && (tableId === null || g.seat))) continue
      const p = occ.place(id, tableId)
      patches.push({ id, ...p })
    }
    if (!patches.length) return
    const byId = new Map(patches.map((p) => [p.id, p]))
    setGuests((prev) => prev.map((g) => (byId.has(g.id) ? { ...g, ...byId.get(g.id) } : g)))
    return run(() => backend.updateGuests(patches))
  }, [guests, tables, run])

  const addGuest = useCallback((rec) => run(async () => {
    const occ = makeOccupancy(guests, tables)
    const place = rec.table_id ? occ.place('__new', rec.table_id, rec.seat) : { table_id: null, seat: null }
    await backend.insertGuests([{ ...rec, ...place, source: 'manual' }])
  }), [guests, tables, run])

  const updateGuest = useCallback((id, patch) => run(async () => {
    const g = guests.find((x) => x.id === id)
    let place = {}
    if (patch.table_id !== undefined && (patch.table_id !== g.table_id || patch.seat !== g.seat)) {
      const occ = makeOccupancy(guests, tables)
      place = occ.place(id, patch.table_id || null, patch.seat)
    }
    await backend.updateGuests([{ id, ...patch, ...place }])
  }), [guests, tables, run])

  const deleteGuests = useCallback((ids) => run(() => backend.deleteGuests(ids)), [run])
  const updateTable = useCallback((id, patch) => run(() => backend.updateTable(id, patch)), [run])

  const value = {
    tables, guests, batches, loading, error, reload, tableById, stats,
    assign, addGuest, updateGuest, deleteGuests, updateTable, run,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useData = () => useContext(Ctx)
