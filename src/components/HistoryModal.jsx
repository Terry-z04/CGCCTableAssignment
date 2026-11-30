// Version history: every import saves the seating first; people can also save a version by hand.
// Restoring a version saves the current seating first, so a restore can be undone too.
import { useEffect, useState } from 'react'
import { backend } from '../lib/backend.js'
import { useData, displayName } from '../lib/store.jsx'
import { downloadSeatingExcel } from '../lib/excel.js'

const fmt = (iso) =>
  new Date(iso).toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

const REASON = { import: 'Before import', restore: 'Before restore', manual: 'Saved by hand' }

/** What restoring `snap` would change compared with `now`. */
function compare(snapGuests, nowGuests) {
  const now = new Map(nowGuests.map((g) => [g.id, g]))
  const snap = new Map(snapGuests.map((g) => [g.id, g]))
  const moved = []; const back = []; const gone = []
  for (const s of snapGuests) {
    const n = now.get(s.id)
    if (!n) back.push(s)
    else if ((n.table_id || null) !== (s.table_id || null)) moved.push({ g: s, from: n.table_id, to: s.table_id })
  }
  for (const n of nowGuests) if (!snap.has(n.id)) gone.push(n)
  return { moved, back, gone }
}

export default function HistoryModal({ onClose }) {
  const { guests, reload, run } = useData()
  const [versions, setVersions] = useState(null)
  const [err, setErr] = useState('')
  const [label, setLabel] = useState('')
  const [busy, setBusy] = useState(false)
  const [preview, setPreview] = useState(null) // { version, diff }

  const load = () => backend.listVersions().then(setVersions).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])

  const save = async (e) => {
    e.preventDefault()
    setBusy(true)
    try {
      await backend.createVersion(label.trim() || `Saved ${fmt(new Date().toISOString())}`, 'manual')
      setLabel('')
      await load()
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }

  const openPreview = async (v) => {
    setBusy(true)
    try {
      const full = await backend.getVersion(v.id)
      setPreview({ version: full, diff: compare(full.data.guests, guests) })
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }

  const download = async (v) => {
    try {
      const full = await backend.getVersion(v.id)
      const stamp = new Date(v.created_at).toLocaleString('sv-SE', { timeZone: 'America/Chicago' }).slice(0, 16).replace(/[: ]/g, '-')
      await downloadSeatingExcel(full.data.guests, full.data.tables, `version-${stamp}`)
    } catch (ex) { setErr(ex.message) }
  }

  const restore = async () => {
    setBusy(true)
    await run(() => backend.restoreVersion(preview.version.id))
    setPreview(null)
    setBusy(false)
    await load()
    await reload()
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide history">
        <div className="modal-head">
          <h3>{preview ? `Restore “${preview.version.label}”?` : 'Version history'}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>

        {err && <p className="bad pad">{err}</p>}

        {!preview && (
          <>
            <form className="history-save" onSubmit={save}>
              <input className="input" placeholder="Name this version (optional), e.g. “Sent to venue Dec 5”" value={label} onChange={(e) => setLabel(e.target.value)} />
              <button className="btn btn-primary" disabled={busy}>Save current seating</button>
            </form>
            <div className="modal-body">
              <p className="muted small">The seating is saved automatically before every import and before every restore. Restoring replaces all guests and seats with that version.</p>
              {versions === null && !err && <div className="empty">Loading…</div>}
              {versions?.length === 0 && <div className="empty">No versions yet. One is created the first time someone applies an import, or save one above.</div>}
              {versions?.length > 0 && (
                <table className="list-table history-table">
                  <thead><tr><th>When</th><th>Version</th><th>Guests</th><th>By</th><th /></tr></thead>
                  <tbody>
                    {versions.map((v) => (
                      <tr key={v.id}>
                        <td className="nowrap">{fmt(v.created_at)}</td>
                        <td><b>{v.label}</b><div className="muted small">{REASON[v.reason] || v.reason}</div></td>
                        <td className="nowrap">{v.seated_count}/{v.guest_count} seated</td>
                        <td className="muted small">{v.created_by || '—'}</td>
                        <td className="nowrap right">
                          <button className="btn btn-sm" onClick={() => download(v)}>Excel</button>{' '}
                          <button className="btn btn-sm" onClick={() => openPreview(v)} disabled={busy}>Restore…</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {preview && (
          <>
            <div className="modal-body">
              <p>Saved {fmt(preview.version.created_at)}{preview.version.created_by ? ` by ${preview.version.created_by}` : ''}: {preview.version.seated_count} of {preview.version.guest_count} guests seated.</p>
              <div className="restore-summary">
                <div><b>{preview.diff.moved.length}</b> guests change table</div>
                <div><b>{preview.diff.back.length}</b> come back</div>
                <div className={preview.diff.gone.length ? 'bad' : ''}><b>{preview.diff.gone.length}</b> added since will be removed</div>
              </div>
              {preview.diff.moved.length + preview.diff.back.length + preview.diff.gone.length === 0 && <p className="ok">This version matches the current seating.</p>}
              <ul className="restore-list">
                {preview.diff.moved.slice(0, 200).map(({ g, from, to }) => <li key={'m' + g.id}>{displayName(g)} · {g.affiliation || '—'}: <b>{from || 'unseated'}</b> → <b>{to || 'unseated'}</b></li>)}
                {preview.diff.back.map((g) => <li key={'b' + g.id}>{displayName(g)} · {g.affiliation || '—'}: comes back{g.table_id ? ` at ${g.table_id}` : ''}</li>)}
                {preview.diff.gone.map((g) => <li key={'g' + g.id} className="bad">{displayName(g)} · {g.affiliation || '—'}: removed</li>)}
              </ul>
            </div>
            <div className="modal-foot">
              <span className="muted small">The current seating is saved to History first, so you can undo this.</span>
              <span className="grow" />
              <button className="btn" onClick={() => setPreview(null)} disabled={busy}>Back</button>
              <button className="btn btn-primary" onClick={restore} disabled={busy}>{busy ? 'Restoring…' : 'Restore this version'}</button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
