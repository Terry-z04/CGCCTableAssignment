import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { backend } from './backend.js'
import { tableSortKey } from './layout.js'

export const displayName = (g) => {
  const n = [g.first_name, g.last_name].filter(Boolean).join(' ').trim()
  return n || 'TBD'
}
export const isPlaceholder = (g) => !g.first_name && !g.last_name
import { affKey, affLabel, isTbdAffiliation, TBD_AFFILIATION, personKey } from './names.js'
export { affKey, affLabel, isTbdAffiliation, TBD_AFFILIATION, personKey }
export const guestKey = (g) => personKey(g.first_name, g.last_name)
/** "BDO (Taft Law)" when the guest's own company differs from the hosting affiliation. */
export const companyLine = (g) =>
  g.original_company && g.original_company.trim().toLowerCase() !== (g.affiliation || '').trim().toLowerCase()
    ? `${affLabel(g.affiliation)} (${g.original_company.trim()})`
    : affLabel(g.affiliation)
export const isVip = (g) => !!g.vip_cocktail
export const noDinner = (g) => g.attending_dinner === false
export const isHeadTable = (g) => !!g.head_table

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
  const [profiles, setProfiles] = useState([])
  const [profilesMissing, setProfilesMissing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const reloadTimer = useRef(null)

  const reload = useCallback(async () => {
    try {
      const d = await backend.load()
      setTables(d.tables.slice().sort((a, b) => tableSortKey(a) - tableSortKey(b)))
      setGuests(d.guests)
      setBatches(d.batches)
      setProfiles(d.profiles || [])
      setProfilesMissing(!!d.profilesMissing)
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
    const noDinner = guests.filter((g) => g.attending_dinner === false && !g.table_id).length
    return { byTable, seated, unseated: guests.length - seated - noDinner, noDinner, capacity }
  }, [guests, tables])

  /**
   * Move several guests, each to its own table (null = unseat). Everyone moving is lifted out
   * first, so two tables can swap. A guest keeps their seat number when it's free at the new table.
   */
  const assignMany = useCallback((moves) => {
    const occ = makeOccupancy(guests, tables)
    const byGuest = new Map(guests.map((g) => [g.id, g]))
    const todo = moves.filter(({ id, tableId }) => {
      const g = byGuest.get(id)
      return g && !(g.table_id === (tableId || null) && (tableId === null || g.seat))
    })
    if (!todo.length) return
    for (const { id } of todo) occ.place(id, null)
    const patches = todo.map(({ id, tableId, seat }) => ({ id, ...occ.place(id, tableId || null, seat ?? byGuest.get(id).seat) }))
    const byId = new Map(patches.map((p) => [p.id, p]))
    setGuests((prev) => prev.map((g) => (byId.has(g.id) ? { ...g, ...byId.get(g.id) } : g)))
    return run(() => backend.updateGuests(patches))
  }, [guests, tables, run])

  /** Assign (or unassign with tableId=null) a set of guests. */
  const assign = useCallback((ids, tableId) => assignMany(ids.map((id) => ({ id, tableId }))), [assignMany])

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
  /** Plain field updates (no seat logic). */
  const updateMany = useCallback((patches) => {
    const byId = new Map(patches.map((p) => [p.id, p]))
    setGuests((prev) => prev.map((g) => (byId.has(g.id) ? { ...g, ...byId.get(g.id) } : g)))
    return run(() => backend.updateGuests(patches))
  }, [run])
  const updateTable = useCallback((id, patch) => run(() => backend.updateTable(id, patch)), [run])

  // Columns added in Dec 2026: if the database hasn't been updated (schema.sql not re-run), say so
  const missingColumns = useMemo(() => {
    const g = guests[0]
    return g ? ['original_company', 'list_owner', 'attending_dinner', 'head_table'].filter((c) => !(c in g)) : []
  }, [guests])

  // Photo + program role (speaker, MC, award…) by person, kept across reloads
  const profileByKey = useMemo(() => new Map(profiles.map((p) => [p.name_key, p])), [profiles])
  const profileFor = useCallback((g) => (g ? profileByKey.get(guestKey(g)) || null : null), [profileByKey])
  const saveProfile = useCallback((profile) => {
    setProfiles((prev) => [...prev.filter((p) => p.name_key !== profile.name_key), { ...(prev.find((p) => p.name_key === profile.name_key) || {}), ...profile }])
    return run(() => backend.saveProfile(profile))
  }, [run])

  const value = {
    profiles, profileFor, saveProfile, profilesMissing,
    missingColumns, tables, guests, batches, loading, error, reload, tableById, stats,
    assign, assignMany, updateMany, addGuest, updateGuest, deleteGuests, updateTable, run,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const useData = () => useContext(Ctx)
