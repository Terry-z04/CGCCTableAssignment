// Compare an incoming guest list (import batch) with what is in the app.
import { affKey, isTbdAffiliation } from './names.js'
import { similarAffiliation, findSimilarGuests } from './similar.js'

export const FIELD_LABELS = {
  first_name: 'First name',
  last_name: 'Last name',
  chinese_name: 'Chinese name',
  affiliation: 'Affiliation',
  list_owner: 'Guest list',
  original_company: 'Original company',
  job_title: 'Job title',
  email: 'Email',
  phone: 'Phone',
  category: 'Category',
  pending: 'Pending confirmation',
  attending_dinner: 'Attending dinner',
  head_table: 'Head table',
  table_id: 'Table',
}
const TEXT_FIELDS = ['first_name', 'last_name', 'chinese_name', 'affiliation', 'original_company', 'job_title', 'email', 'phone', 'category']

const nameKey = (r) => [r.first_name, r.last_name].filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').trim()
const emailKey = (s) => (s || '').toLowerCase().split(/[,;\s]+/).filter(Boolean)[0] || ''
const same = (a, b) => (a ?? '').toString().trim().toLowerCase() === (b ?? '').toString().trim().toLowerCase()

function index(guests, keyFn) {
  const m = new Map()
  for (const g of guests) {
    const k = keyFn(g)
    if (!k) continue
    if (!m.has(k)) m.set(k, [])
    m.get(k).push(g)
  }
  return m
}

/**
 * Returns { added, changed, unchanged, missing }
 *  added:   incoming rows with no match in the app
 *  changed: [{ guest, rec, diffs: [{field, app, file, defaultChoice}] }]
 *  missing: app guests (from earlier imports) that are not in this file
 */
export function reconcile(records, guests) {
  const used = new Set()
  const byName = index(guests, nameKey)
  const byEmail = index(guests, (g) => emailKey(g.email))
  // Same sheet slot ("16-3") and the same or a similar company (the sheet may rename "Fuyao" → "Fuyao Glass Illinois, Inc.")
  const bySlotRef = index(guests, (g) => g.source_ref || '')
  const slotMatches = (rec) => (bySlotRef.get(rec.source_ref) || []).filter((g) =>
    affKey(g.affiliation) === affKey(rec.affiliation) || similarAffiliation(g.affiliation, rec.affiliation) ||
    (g.original_company && similarAffiliation(g.original_company, rec.affiliation)))
  const free = (list) => (list || []).filter((g) => !used.has(g.id))

  const added = []
  const changed = []
  let unchanged = 0

  for (const rec of records) {
    const nk = nameKey(rec)
    const slot = !!rec.source_ref
    let match = null
    if (nk) {
      let c = free(byName.get(nk))
      if (c.length > 1) c = c.filter((g) => affKey(g.affiliation) === affKey(rec.affiliation)).concat(c)
      match = c[0] || null
      // A named row may fill a "TBD" placeholder seat (same email, or same sheet slot + company)
      if (!match && emailKey(rec.email)) match = free(byEmail.get(emailKey(rec.email))).find((g) => !nameKey(g)) || null
      if (!match && slot) match = free(slotMatches(rec)).find((g) => !nameKey(g)) || null
    } else if (slot) {
      match = free(slotMatches(rec))[0] || null
    }

    if (!match) { added.push(rec); continue }
    used.add(match.id)

    const diffs = []
    // Someone already on another person's list: keep what's in the app unless the app field is empty
    const foreign = !!(rec.list_owner && match.list_owner && !same(rec.list_owner, match.list_owner))
    for (const f of TEXT_FIELDS) {
      if (!rec[f]) continue // blank in the file never wipes app data
      if (f === 'affiliation' && isTbdAffiliation(rec[f])) continue // nor does "TBD"
      const appHas = f === 'affiliation' ? !isTbdAffiliation(match[f]) : !!match[f]
      if (!same(rec[f], match[f])) diffs.push({ field: f, app: match[f] ?? '', file: rec[f], defaultChoice: foreign && appHas ? 'app' : 'file' })
    }
    if (rec.list_owner && !same(rec.list_owner, match.list_owner)) {
      // Someone already on another person's list stays theirs unless you choose otherwise
      diffs.push({ field: 'list_owner', app: match.list_owner || '', file: rec.list_owner, defaultChoice: match.list_owner ? 'app' : 'file' })
    }
    // Only an explicit "No" in the file changes dinner attendance (a blank cell says nothing)
    if (rec.attending_dinner === false && match.attending_dinner !== false) {
      diffs.push({ field: 'attending_dinner', app: true, file: false, defaultChoice: match.table_id ? 'app' : 'file' })
    }
    // The head-table tag is only ever added by an import (untagging is done in the app)
    if (rec.head_table && !match.head_table) {
      diffs.push({ field: 'head_table', app: false, file: true, defaultChoice: 'file' })
    }
    if (!!rec.pending !== !!match.pending) {
      diffs.push({ field: 'pending', app: !!match.pending, file: !!rec.pending, defaultChoice: 'file' })
    }
    if (rec.table_id && rec.table_id !== match.table_id) {
      diffs.push({
        field: 'table_id',
        app: match.table_id || '',
        file: rec.table_id,
        fileSeat: rec.seat,
        // Seats already set in the app win by default; unseated guests take the sheet's table
        defaultChoice: match.table_id ? 'app' : 'file',
      })
    }
    if (diffs.length) changed.push({ guest: match, rec, diffs })
    else unchanged++
  }

  // Real data changes first, seat-only differences (usually moves made in the app) last
  const seatOnly = (c) => c.diffs.every((d) => d.field === 'table_id')
  changed.sort((a, b) => seatOnly(a) - seatOnly(b))

  // Guests from earlier imports that this file doesn't mention. Suggest removing (pre-tick) the ones whose
  // seat the file now gives to someone else, and unnamed TBD seats the file no longer reserves.
  // Only tables this file actually covers count (a partial file must not wipe everyone else's TBD seats),
  // and a file that belongs to one person's list (e.g. Ray's) is only compared with that person's guests.
  const claimed = new Map()
  for (const rec of records) if (rec.table_id && rec.seat) claimed.set(`${rec.table_id}-${rec.seat}`, rec)
  const fileTables = new Set(records.map((r) => r.table_id).filter(Boolean))
  const owners = new Set(records.map((r) => (r.list_owner || '').toLowerCase()))
  const fileOwner = owners.size === 1 ? [...owners][0] : ''
  const missing = guests
    .filter((g) => !used.has(g.id) && g.source === 'import')
    .filter((g) => !fileOwner || (g.list_owner || '').toLowerCase() === fileOwner)
    .map((g) => {
      const by = g.table_id && g.seat ? claimed.get(`${g.table_id}-${g.seat}`) : null
      const tbd = !nameKey(g) && fileTables.has(g.table_id)
      return { ...g, replacedBy: by || null, suggestRemove: !!by || tbd, reason: by ? 'seat taken in file' : tbd ? 'TBD seat no longer in file' : '' }
    })

  // New rows that look like someone already in the app (or earlier in this same file)
  const pool = guests.filter((g) => !used.has(g.id))
  const seen = []
  const addedOut = added.map((rec, i) => {
    let dupe = null
    if (nameKey(rec) || emailKey(rec.email)) {
      const best = findSimilarGuests(rec, [...pool, ...seen], null, { loose: true })[0]
      if (best && best.score >= 55) {
        const inFile = String(best.guest.id).startsWith('__file')
        // Strong matches default to "same person"; weaker ones are only flagged
        dupe = { ...best, inFile, defaultLink: !inFile && best.score >= 70 }
      }
      seen.push({ ...rec, id: `__file${i}` })
    }
    return dupe ? { ...rec, possibleDupe: dupe } : rec
  })
  return { added: addedOut, changed, unchanged, missing }
}
