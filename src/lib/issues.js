// Things worth a second look before the gala: possible duplicate guests and seating problems.
// Pure functions (no React) so the Check page and the Excel export share them.
import { findSimilarGuests, normName } from './similar.js'
import { isTbdAffiliation } from './names.js'

const named = (g) => !!(g.first_name || g.last_name)
export const pairKey = (a, b) => [a.id, b.id].sort().join('~')

/**
 * Possible duplicates: the same or a very similar person entered twice (within one list or across lists).
 * Returns [{ key, a, b, score, reasons }], strongest first. `dismissed` = Set of pair keys marked "different people".
 */
export function findDuplicatePairs(guests, dismissed = new Set()) {
  const people = guests.filter(named)
  // Only compare people who share a last name, a first name (catches swapped names and last-name typos),
  // an email or a Chinese name — fast enough to run on every change.
  const idx = new Map()
  const add = (k, g) => { if (!k) return; if (!idx.has(k)) idx.set(k, []); idx.get(k).push(g) }
  const keys = (g) => [`l:${normName(g.last_name)}`, `f:${normName(g.first_name)}`, `l:${normName(g.first_name)}`,
    g.email ? `e:${String(g.email).toLowerCase().split(/[,;\s]+/)[0]}` : '', g.chinese_name ? `c:${normName(g.chinese_name)}` : '']
    .filter((k) => k.length > 2)
  for (const g of people) for (const k of new Set(keys(g))) add(k, g)
  const seen = new Set()
  const out = []
  for (const g of people) {
    const cands = new Set()
    for (const k of keys(g)) for (const x of idx.get(k) || []) if (x !== g) cands.add(x)
    // loose: a contact email shared by a whole table doesn't make two named people the same
    for (const m of findSimilarGuests(g, [...cands], g.id, { loose: true })) {
      if (m.score < 60) continue
      const key = pairKey(g, m.guest)
      if (seen.has(key) || dismissed.has(key)) continue
      seen.add(key)
      const reasons = [...m.reasons]
      if ([g, m.guest].some((x) => isTbdAffiliation(x.affiliation))) reasons.push('one has no company yet (could be a placeholder)')
      out.push({ key, a: g, b: m.guest, score: m.score, reasons })
    }
  }
  return out.sort((x, y) => y.score - x.score)
}

/** Seating problems, grouped by kind: [{ kind, title, help, items: [{ text, guests: [] }] }] */
export function findSeatingIssues(guests, tables) {
  const byTable = new Map()
  for (const g of guests) if (g.table_id) byTable.set(g.table_id, [...(byTable.get(g.table_id) || []), g])
  const tableById = new Map(tables.map((t) => [t.id, t]))
  const isHead = (id) => /^L\d$/.test(id || '')

  const over = []
  const twice = []
  const noSeat = []
  for (const t of tables) {
    const list = byTable.get(t.id) || []
    if (list.length > t.capacity) over.push({ text: `${t.id}: ${list.length} guests for ${t.capacity} seats`, guests: list })
    const bySeat = new Map()
    for (const g of list) if (g.seat) bySeat.set(g.seat, [...(bySeat.get(g.seat) || []), g])
    for (const [seat, gs] of bySeat) if (gs.length > 1) twice.push({ text: `${t.id} seat ${seat}`, guests: gs })
    const bad = list.filter((g) => !g.seat || g.seat > t.capacity)
    if (bad.length) noSeat.push({ text: `${t.id}: ${bad.length} without a seat number`, guests: bad })
  }
  const unknownTable = guests.filter((g) => g.table_id && !tableById.has(g.table_id))
  const headAway = guests.filter((g) => g.head_table && g.attending_dinner !== false && !isHead(g.table_id))
  const notTagged = guests.filter((g) => isHead(g.table_id) && !g.head_table)
  const unseated = guests.filter((g) => !g.table_id && g.attending_dinner !== false)
  // Seats held for someone's guest ("Guest of Xin He"): the guest's name is still to come
  const nameKey = (g) => [g.first_name, g.last_name].filter(Boolean).join(' ').trim().toLowerCase()
  const held = guests.filter((g) => /^guest of /i.test(nameKey(g))).map((g) => {
    const host = nameKey(g).replace(/^guest of /, '')
    const hostG = guests.find((x) => x !== g && nameKey(x) === host)
    const where = hostG ? (hostG.table_id ? `${hostG.table_id}${hostG.seat ? `-${hostG.seat}` : ''}` : 'unseated') : 'not on the list'
    return { text: `${g.table_id || 'unseated'}${g.seat ? `-${g.seat}` : ''} held for ${host.replace(/\b\w/g, (c) => c.toUpperCase())}'s guest — ${host.replace(/\b\w/g, (c) => c.toUpperCase())} sits at ${where}`, guests: hostG ? [g, hostG] : [g] }
  })

  return [
    { kind: 'over', title: 'Tables over capacity', help: 'More guests than seats.', items: over },
    { kind: 'twice', title: 'Seat used twice', help: 'Two guests have the same seat number.', items: twice },
    { kind: 'noseat', title: 'Seated without a seat number', help: 'They have a table but no (valid) seat number.', items: noSeat },
    { kind: 'unknown', title: 'Unknown table', help: 'Seated at a table that is not on the floor plan.', items: unknownTable.map((g) => ({ text: g.table_id, guests: [g] })) },
    { kind: 'head', title: 'Head-table guests not at the head tables', help: 'Tagged “Head table” but not seated at L1 / L2.', items: headAway.map((g) => ({ text: g.table_id || 'unseated', guests: [g] })) },
    { kind: 'untagged', title: 'At a head table without the “Head table” tag', help: 'Fine if intended; otherwise move them or add the tag.', items: notTagged.map((g) => ({ text: g.table_id, guests: [g] })) },
    { kind: 'held', title: 'Seats held for a guest (name to come)', help: 'The host sits elsewhere (e.g. the head table); this seat is kept for their guest. Open the seat and type the guest’s name when you have it.', items: held },
    { kind: 'unseated', title: 'Unseated (attending the dinner)', help: 'On the guest list, attending, but no table yet.', items: unseated.map((g) => ({ text: '', guests: [g] })) },
  ]
}
