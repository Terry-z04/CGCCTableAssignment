// Data access. Uses Supabase when VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are set,
// otherwise a browser-only demo store (nothing leaves the browser).
import { createClient } from '@supabase/supabase-js'

// Accept the project URL however it was pasted: the "RESTful endpoint"
// (https://ref.supabase.co/rest/v1/), a trailing slash or stray spaces would otherwise make
// every sign-in fail with "Invalid path specified in request URL".
const normalizeUrl = (u) =>
  (u || '').trim().replace(/\/+(rest|auth|realtime|storage|functions)\/v1(\/.*)?$/i, '').replace(/\/+$/, '')
const url = normalizeUrl(import.meta.env.VITE_SUPABASE_URL)
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || '').trim()

// Invite / password-reset links. Read them before the Supabase client consumes the URL.
//  • token_hash link (recommended email template):  /?token_hash=…&type=invite|recovery
//    – nothing is used up until the person clicks "Continue", so email scanners that
//      pre-open links (Outlook Safe Links, Defender…) can't burn the invite.
//  • default Supabase link:                          /#access_token=…&type=invite|recovery
//  • failed link:                                    /#error=access_denied&error_code=otp_expired…
export const authLink = (() => {
  const empty = { type: null, tokenHash: null, error: null }
  if (typeof window === 'undefined') return empty
  const h = new URLSearchParams(window.location.hash.replace(/^#/, ''))
  const q = new URLSearchParams(window.location.search)
  const t = q.get('type') || h.get('type')
  const type = t === 'invite' || t === 'recovery' ? t : null
  const tokenHash = q.get('token_hash')
  const code = h.get('error_code') || q.get('error_code') || h.get('error') || q.get('error')
  const error = code ? { code, description: (h.get('error_description') || q.get('error_description') || '').replace(/\+/g, ' ') } : null
  return { type, tokenHash: tokenHash && type ? tokenHash : null, error }
})()
export const authLinkType = authLink.tokenHash ? null : authLink.type

/** Remove auth tokens / errors from the address bar. */
export function cleanAuthUrl() {
  window.history.replaceState(null, '', window.location.pathname)
}

export const supabase = url && key ? createClient(url, key) : null
// Browser-only demo store: local dev, or a build that explicitly sets VITE_DEMO_MODE=true.
export const isDemo = !supabase && (import.meta.env.DEV || import.meta.env.VITE_DEMO_MODE === 'true')
// A deployed build without Supabase settings stays locked instead of falling back to demo.
export const isMisconfigured = !supabase && !isDemo

/** True when the signed-in user's email is on the team allow-list (public.team_members). */
export async function checkMembership() {
  const { data, error } = await supabase.rpc('is_team_member')
  if (error) throw error
  return data === true
}

/** { email, name } from the team list, or null. Works even before schema.sql adds my_profile(). */
export async function getMyProfile() {
  const { data, error } = await supabase.rpc('my_profile')
  if (error) return null
  return data
}

export async function setMyName(name) {
  const { error } = await supabase.rpc('set_my_name', { p_name: name })
  if (error) throw error
}

/** Best name to show for a signed-in user. */
export function displayNameFor(session, profile) {
  const meta = session?.user?.user_metadata || {}
  const n = profile?.name || meta.full_name || meta.name
  if (n) return n
  const local = (session?.user?.email || '').split('@')[0]
  return local.split(/[._-]+/).filter(Boolean).map((w) => w[0].toUpperCase() + w.slice(1)).join(' ') || session?.user?.email || ''
}

const GUEST_COLS = [
  'first_name', 'last_name', 'chinese_name', 'affiliation', 'original_company', 'list_owner', 'attending_dinner', 'head_table', 'job_title', 'email', 'phone',
  'category', 'pending', 'vip_cocktail', 'members_meeting', 'table_id', 'seat', 'source', 'source_ref', 'notes',
]

export function pickGuestFields(obj) {
  const out = {}
  for (const k of GUEST_COLS) if (obj[k] !== undefined) out[k] = obj[k] === '' ? null : obj[k]
  if (out.affiliation === null || (out.affiliation !== undefined && !String(out.affiliation).trim())) out.affiliation = 'TBD'
  if (out.attending_dinner === null) delete out.attending_dinner
  if (out.head_table === null) out.head_table = false
  return out
}

// ───────────────────────────── Supabase ─────────────────────────────
const sb = {
  async load() {
    const [t, g, b] = await Promise.all([
      supabase.from('event_tables').select('*'),
      supabase.from('guests').select('*').limit(5000),
      supabase.from('import_batches').select('*').eq('status', 'pending').order('created_at', { ascending: false }),
    ])
    for (const r of [t, g, b]) if (r.error) throw r.error
    // Photos / program roles live in their own table (kept across reloads). Missing table = schema not re-run yet.
    const pr = await supabase.from('guest_profiles').select('*')
    return { tables: t.data, guests: g.data, batches: b.data, profiles: pr.error ? [] : pr.data, profilesMissing: !!pr.error }
  },
  async saveProfile(profile) {
    const { error } = await supabase.from('guest_profiles').upsert({ ...profile, updated_at: new Date().toISOString() })
    if (error) throw error
  },
  async updateGuests(patches) {
    const results = await Promise.all(
      patches.map(({ id, ...rest }) => supabase.from('guests').update(pickGuestFields(rest)).eq('id', id)),
    )
    const err = results.find((r) => r.error)
    if (err) throw err.error
  },
  async insertGuests(records) {
    if (!records.length) return []
    const { data, error } = await supabase.from('guests').insert(records.map(pickGuestFields)).select('*')
    if (error) throw error
    return data
  },
  async deleteGuests(ids) {
    if (!ids.length) return
    const { error } = await supabase.from('guests').delete().in('id', ids)
    if (error) throw error
  },
  async updateTable(id, patch) {
    const { error } = await supabase.from('event_tables').update(patch).eq('id', id)
    if (error) throw error
  },
  async createBatch(label, source, records) {
    const { data: batch, error } = await supabase
      .from('import_batches')
      .insert({ label, source, row_count: records.length })
      .select('*')
      .single()
    if (error) throw error
    const rows = records.map((r, i) => ({ batch_id: batch.id, row_num: r.row_num ?? i + 1, data: r }))
    for (let i = 0; i < rows.length; i += 500) {
      const { error: e2 } = await supabase.from('import_rows').insert(rows.slice(i, i + 500))
      if (e2) throw e2
    }
    return batch
  },
  async getBatchRows(batchId) {
    const { data, error } = await supabase
      .from('import_rows').select('data,row_num').eq('batch_id', batchId).order('row_num').limit(5000)
    if (error) throw error
    return data.map((r) => r.data)
  },
  async resolveBatch(id, status, summary) {
    const { error } = await supabase
      .from('import_batches')
      .update({ status, summary, resolved_at: new Date().toISOString() })
      .eq('id', id)
    if (error) throw error
    // The staged copy holds contact details; drop it once the import is decided.
    const { error: e2 } = await supabase.from('import_rows').delete().eq('batch_id', id)
    if (e2) throw e2
  },
  async listVersions() {
    const { data, error } = await supabase
      .from('seating_versions')
      .select('id,label,reason,created_by,created_at,guest_count,seated_count')
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw error
    return data
  },
  async getVersion(id) {
    const { data, error } = await supabase.from('seating_versions').select('*').eq('id', id).single()
    if (error) throw error
    return data
  },
  async createVersion(label, reason = 'manual') {
    const { data, error } = await supabase.rpc('create_seating_version', { p_label: label, p_reason: reason })
    if (error) throw error
    return data
  },
  async restoreVersion(id) {
    const { data, error } = await supabase.rpc('restore_seating_version', { p_id: id })
    if (error) throw error
    return data
  },
  subscribe(onChange) {
    const ch = supabase
      .channel('seating')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guests' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'event_tables' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'import_batches' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guest_profiles' }, onChange)
      .subscribe()
    return () => supabase.removeChannel(ch)
  },
}

// ───────────────────────────── Demo (browser only) ─────────────────────────────
const LS_KEY = 'cgcc-chicago-seating-demo-v1'

function defaultTables() {
  const t = []
  for (let n = 1; n <= 46; n++) {
    const id = n <= 14 ? `P${n}` : String(n)
    t.push({ id, label: id, number: n, kind: 'round', capacity: 12, is_premium: n <= 14, notes: null })
  }
  t.push({ id: 'L1', label: 'Head Table 1', number: null, kind: 'long', capacity: 22, is_premium: false, notes: null })
  t.push({ id: 'L2', label: 'Head Table 2', number: null, kind: 'long', capacity: 22, is_premium: false, notes: null })
  return t
}

function readLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY)
    if (raw) return JSON.parse(raw)
  } catch { /* ignore */ }
  return { tables: defaultTables(), guests: [], batches: [], rows: {} }
}
function writeLocal(db) {
  try { localStorage.setItem(LS_KEY, JSON.stringify(db)) } catch { /* ignore */ }
}
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2))

const local = {
  async load() {
    const db = readLocal()
    return { tables: db.tables, guests: db.guests, batches: db.batches.filter((b) => b.status === 'pending'), profiles: db.profiles || [] }
  },
  async saveProfile(profile) {
    const db = readLocal()
    const list = (db.profiles || []).filter((p) => p.name_key !== profile.name_key)
    const prev = (db.profiles || []).find((p) => p.name_key === profile.name_key) || {}
    db.profiles = [...list, { ...prev, ...profile }]
    writeLocal(db)
  },
  async updateGuests(patches) {
    const db = readLocal()
    const byId = new Map(patches.map((p) => [p.id, p]))
    db.guests = db.guests.map((g) => (byId.has(g.id) ? { ...g, ...pickGuestFields(byId.get(g.id)), updated_at: new Date().toISOString() } : g))
    writeLocal(db)
  },
  async insertGuests(records) {
    const db = readLocal()
    const now = new Date().toISOString()
    const rows = records.map((r) => ({ id: uid(), created_at: now, updated_at: now, ...pickGuestFields(r) }))
    db.guests.push(...rows)
    writeLocal(db)
    return rows
  },
  async deleteGuests(ids) {
    const db = readLocal()
    const s = new Set(ids)
    db.guests = db.guests.filter((g) => !s.has(g.id))
    writeLocal(db)
  },
  async updateTable(id, patch) {
    const db = readLocal()
    db.tables = db.tables.map((t) => (t.id === id ? { ...t, ...patch } : t))
    writeLocal(db)
  },
  async createBatch(label, source, records) {
    const db = readLocal()
    const batch = { id: uid(), label, source, status: 'pending', row_count: records.length, created_at: new Date().toISOString() }
    db.batches.unshift(batch)
    db.rows[batch.id] = records
    writeLocal(db)
    return batch
  },
  async getBatchRows(batchId) {
    return readLocal().rows[batchId] || []
  },
  async resolveBatch(id, status, summary) {
    const db = readLocal()
    db.batches = db.batches.map((b) => (b.id === id ? { ...b, status, summary } : b))
    delete db.rows[id]
    writeLocal(db)
  },
  async listVersions() {
    return (readLocal().versions || []).map(({ data, ...v }) => v)
  },
  async getVersion(id) {
    return (readLocal().versions || []).find((v) => v.id === id)
  },
  async createVersion(label, reason = 'manual') {
    const db = readLocal()
    const v = {
      id: uid(), label, reason, created_by: 'demo', created_at: new Date().toISOString(),
      guest_count: db.guests.length, seated_count: db.guests.filter((g) => g.table_id).length,
      data: { guests: db.guests, tables: db.tables },
    }
    db.versions = [v, ...(db.versions || [])]
    writeLocal(db)
    return v.id
  },
  async restoreVersion(id) {
    const v = (readLocal().versions || []).find((x) => x.id === id)
    if (!v) throw new Error('version not found')
    const backup = await local.createVersion('Before restoring: ' + v.label, 'restore')
    const db = readLocal()
    const snapTables = new Map(v.data.tables.map((t) => [t.id, t]))
    db.tables = db.tables.map((t) => (snapTables.has(t.id) ? { ...t, capacity: snapTables.get(t.id).capacity, notes: snapTables.get(t.id).notes } : t))
    db.guests = v.data.guests
    writeLocal(db)
    return backup
  },
  subscribe(onChange) {
    const h = (e) => { if (e.key === LS_KEY) onChange() }
    window.addEventListener('storage', h)
    return () => window.removeEventListener('storage', h)
  },
}

export const backend = supabase ? sb : local
