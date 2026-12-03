import { useEffect, useMemo, useState } from 'react'
import Backdrop from './Backdrop.jsx'
import { backend } from '../lib/backend.js'
import { useData, displayName, makeOccupancy, affLabel } from '../lib/store.jsx'
import { pickSheet, parseGuestRows, findHeader, applyBatchOptions } from '../lib/importParser.js'
import { reconcile, FIELD_LABELS } from '../lib/reconcile.js'

const fmt = (field, v) => {
  if (field === 'pending' || field === 'attending_dinner' || field === 'head_table') return v ? 'Yes' : 'No'
  if (v === null || v === undefined || v === '') return '—'
  return String(v)
}
const recName = (r) => [r.first_name, r.last_name].filter(Boolean).join(' ') || 'TBD'

/* ───────── Step 1: choose a file and stage it ───────── */
function UploadStep({ onStaged, onClose }) {
  const { guests, tables } = useData()
  const [vipAll, setVipAll] = useState(false)
  const [seatAt, setSeatAt] = useState('')
  const owners = useMemo(() => [...new Set(guests.map((g) => g.list_owner).filter(Boolean))].sort(), [guests])
  const [owner, setOwner] = useState('')
  const [sheets, setSheets] = useState(null)
  const [sheetName, setSheetName] = useState('')
  const [fileName, setFileName] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const parsed = useMemo(() => {
    const s = sheets?.find((x) => x.sheet === sheetName)
    return s ? parseGuestRows(s.data) : null
  }, [sheets, sheetName])
  const shapeInfo = useMemo(() => {
    const s = sheets?.find((x) => x.sheet === sheetName)
    return s ? { tables: s.shapeTables || [], conflicts: s.shapeConflicts || [] } : null
  }, [sheets, sheetName])

  const onFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setErr(''); setFileName(file.name)
    try {
      const { readWorkbook } = await import('../lib/readFile.js') // loaded only when importing
      const wb = await readWorkbook(file)
      setSheets(wb)
      setSheetName((pickSheet(wb) || wb[0]).sheet)
    } catch (ex) { setErr('Could not read that file: ' + ex.message) }
  }

  const stage = async () => {
    setBusy(true)
    try {
      const o = owner.trim()
      const assign = seatAt === 'long' ? tables.filter((t) => t.kind === 'long') : []
      const { records } = applyBatchOptions(parsed.records, { owner: o, vip: vipAll, headTable: seatAt === 'long', assign })
      const batch = await backend.createBatch(`${o ? `${o}'s list · ` : ''}${fileName} · ${sheetName}`, fileName, records)
      onStaged(batch, records)
    } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }

  return (
    <>
      <div className="modal-body">
        <p>Upload the RSVP list as <b>.xlsx</b> or <b>.csv</b> (Google Sheets → File → Download). Nothing changes until you review the differences on the next screen.</p>
        <input type="file" accept=".xlsx,.csv" onChange={onFile} />
        {sheets && sheets.length > 1 && (
          <label className="field-inline">Sheet
            <select className="input input-sm" value={sheetName} onChange={(e) => setSheetName(e.target.value)}>
              {sheets.map((s) => <option key={s.sheet} value={s.sheet} disabled={!findHeader(s.data)}>{s.sheet}{!findHeader(s.data) ? ' (no guest columns)' : ''}</option>)}
            </select>
          </label>
        )}
        <label className="field-inline">Whose guest list is this?
          <input className="input input-sm" list="owner-list" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="e.g. Jie, Ray" style={{ width: 140 }} />
          <datalist id="owner-list">{owners.map((o) => <option key={o} value={o} />)}</datalist>
          <span className="muted small">Tags every guest in this file; leave blank to keep tags as they are.</span>
        </label>
        <div className="checks import-opts">
          <label><input type="checkbox" checked={vipAll} onChange={(e) => setVipAll(e.target.checked)} /> <span className="vip">★</span> Everyone in this file is a VIP</label>
          <label><input type="checkbox" checked={seatAt === 'long'} onChange={(e) => setSeatAt(e.target.checked ? 'long' : '')} /> Head table list: tag them “Head table” and seat them at the head tables (L1, L2) in file order</label>
        </div>
        {parsed && (parsed.headerFound
          ? <>
            <p className="ok">Found <b>{parsed.records.length}</b> guests in “{sheetName}” ({parsed.records.filter((r) => r.table_id).length} with a table).</p>
            {shapeInfo?.tables.length > 0 && (
              <p className="hint">Table numbers read from the numbered circles in the sheet: {shapeInfo.tables.map((t) => t.table).join(', ')}.</p>
            )}
            {shapeInfo?.conflicts.length > 0 && (
              <p className="bad">Rows {shapeInfo.conflicts.map((c) => `${c.rows[0]}–${c.rows[1]} (${c.labels.join(' / ')})`).join(', ')} have more than one table circle and were left unseated.</p>
            )}
          </>
          : <p className="bad">This sheet has no “First Name” / “Company Name” header row.</p>)}
        {err && <p className="bad">{err}</p>}
      </div>
      <div className="modal-foot">
        <span className="grow" />
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!parsed?.records.length || busy} onClick={stage}>{busy ? 'Staging…' : 'Review differences →'}</button>
      </div>
    </>
  )
}

/* ───────── Step 2: review discrepancies ───────── */
function ReviewStep({ batch, records, onClose }) {
  const { guests, tables, run } = useData()
  // Frozen when the pop-up opens so live updates don't reshuffle the rows being reviewed
  const [result] = useState(() => reconcile(records, guests, tables))
  // Not at the gala dinner ("Gala Dinner" = No, or "Members Meeting only"): added to the guest list, never seated
  const notDinner = (r) => r.attending_dinner === false || r.dinner === false || /members meeting only/i.test(r.category || '')
  // Possible duplicates: 'link' = same person as the existing guest, 'new' = add anyway, 'skip' = leave out
  const [dupAction, setDupAction] = useState(() => Object.fromEntries(result.added.map((r, i) => [i,
    // a repeat row in the same file is skipped only when it's the same name AND the same company
    !r.possibleDupe ? 'new' : r.possibleDupe.inFile ? (r.possibleDupe.score >= 110 ? 'skip' : 'new') : r.possibleDupe.defaultLink ? 'link' : 'new'])))
  const [addSel, setAddSel] = useState(() => new Set(result.added.map((_, i) => i)))
  const dupCount = result.added.filter((r) => r.possibleDupe).length
  const [choices, setChoices] = useState(() => {
    const c = {}
    result.changed.forEach((ch, i) => ch.diffs.forEach((d) => { c[`${i}:${d.field}`] = d.defaultChoice }))
    return c
  })
  const [removeSel, setRemoveSel] = useState(() => new Set(result.missing.filter((g) => g.suggestRemove).map((g) => g.id)))
  const [tab, setTab] = useState(result.changed.length ? 'changed' : 'added')
  const [busy, setBusy] = useState(false)
  const [showMissing, setShowMissing] = useState(() => result.missing.some((g) => g.suggestRemove))

  const setAll = (val) => setChoices((c) => Object.fromEntries(Object.keys(c).map((k) => [k, val])))
  const setAllTable = (val) => setChoices((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => [k, k.endsWith(':table_id') ? val : v])))
  // The sheet's tables for the list owner's own guests (people on another person's list keep their seats)
  const sheetSeats = () => setChoices((c) => Object.fromEntries(Object.entries(c).map(([k, v]) => {
    if (!k.endsWith(':table_id')) return [k, v]
    const ch = result.changed[+k.split(':')[0]]
    return [k, ch.foreign || (ch.guest.head_table && /^L/.test(ch.guest.table_id || '')) ? 'app' : 'file']
  })))
  const overrideCount = Object.values(choices).filter((v) => v === 'file').length

  /** What Apply would do with the current choices (pure: also used for the over-capacity preview). */
  const plan = () => {
    const occ = makeOccupancy(guests, tables)
    // free seats of guests being removed first
    for (const id of removeSel) occ.place(id, null)
    const patches = []
    const seatMoves = [] // [patch, guestId, table, seat] — placed after everyone moving has left their old seat
    result.changed.forEach((ch, i) => {
      const patch = { id: ch.guest.id }
      for (const d of ch.diffs) {
        if (choices[`${i}:${d.field}`] !== 'file') continue
        if (d.field === 'table_id') seatMoves.push([patch, ch.guest.id, d.file, d.fileSeat])
        else patch[d.field] = d.file
        if (d.field === 'attending_dinner' && d.file === false) Object.assign(patch, occ.place(ch.guest.id, null))
      }
      patches.push(patch)
    })
    // "Same person" links update the existing guest: seat from the file, VIP, and only fields that are empty
    result.added.forEach((r, i) => {
      if (!addSel.has(i) || !String(dupAction[i]).startsWith('link')) return
      const g = r.possibleDupe.guest
      const patch = { id: g.id }
      for (const f of ['chinese_name', 'job_title', 'email', 'phone', 'original_company', 'notes']) if (r[f] && !g[f]) patch[f] = r[f]
      if (r.vip_cocktail && !g.vip_cocktail) patch.vip_cocktail = true
      if (r.head_table && !g.head_table) patch.head_table = true
      if (dupAction[i] === 'link-move' && r.table_id && r.table_id !== g.table_id) seatMoves.push([patch, g.id, r.table_id, r.seat])
      patches.push(patch)
    })
    // Two passes so swaps work (P1 → P3 while P3 → P5…): everyone leaves their old seat, then sits down
    for (const [, id] of seatMoves) occ.place(id, null)
    for (const [patch, id, table, seat] of seatMoves) Object.assign(patch, occ.place(id, table, seat))
    const inserts = result.added.filter((_, i) => addSel.has(i) && (dupAction[i] || 'new') === 'new').map((r, i) => {
      const dinnerOk = !notDinner(r)
      const place = r.table_id && dinnerOk ? occ.place(`__new${i}`, r.table_id, r.seat) : { table_id: null, seat: null }
      const { row_num, possibleDupe, dinner, ...rest } = r
      return { ...rest, attending_dinner: dinnerOk, ...place, source: 'import' }
    })
    return { patches: patches.filter((p) => Object.keys(p).length > 1), inserts }
  }

  // Tables that would be over capacity after Apply (e.g. two lists using the same table number)
  const overCapacity = useMemo(() => {
    const { patches, inserts } = plan()
    const byId = new Map(patches.map((p) => [p.id, p]))
    const count = new Map()
    const owners = new Map()
    const add = (g) => {
      if (!g.table_id) return
      count.set(g.table_id, (count.get(g.table_id) || 0) + 1)
      if (!owners.has(g.table_id)) owners.set(g.table_id, new Set())
      owners.get(g.table_id).add(g.list_owner || '—')
    }
    for (const g of guests) if (!removeSel.has(g.id)) add({ ...g, ...(byId.get(g.id) || {}) })
    for (const g of inserts) add(g)
    return tables.filter((t) => (count.get(t.id) || 0) > t.capacity)
      .map((t) => ({ id: t.id, n: count.get(t.id), cap: t.capacity, owners: [...owners.get(t.id)].join(' + ') }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choices, addSel, dupAction, removeSel])

  const apply = async () => {
    setBusy(true)
    const { patches, inserts } = plan()
    await run(async () => {
      // Snapshot first: if this fails, nothing is changed. Undo = restore this version in History.
      const versionId = await backend.createVersion(`Before import: ${batch.label}`, 'import')
      await backend.deleteGuests([...removeSel])
      await backend.updateGuests(patches)
      await backend.insertGuests(inserts)
      await backend.resolveBatch(batch.id, 'applied', {
        added: inserts.length, updated: patches.length, removed: removeSel.size, unchanged: result.unchanged, version_id: versionId,
      })
    })
    setBusy(false)
    onClose()
  }

  const dismiss = async () => {
    await run(() => backend.resolveBatch(batch.id, 'dismissed', null))
    onClose()
  }

  return (
    <>
      <div className="review-summary">
        <button className={tab === 'changed' ? 'on' : ''} onClick={() => setTab('changed')}><b>{result.changed.length}</b> with differences</button>
        <button className={tab === 'added' ? 'on' : ''} onClick={() => setTab('added')}><b>{result.added.length}</b> new</button>
        <button className={tab === 'missing' ? 'on' : ''} onClick={() => setTab('missing')}><b>{result.missing.length}</b> not in file</button>
        <span className="muted"><b>{result.unchanged}</b> identical</span>
      </div>

      {overCapacity.length > 0 && (
        <div className="notice review-warn">
          Over capacity after this import: {overCapacity.map((t) => `${t.id} (${t.n}/${t.cap}, ${t.owners})`).join(' · ')}.
          {' '}After applying, open the table and use “Move to table…” for one group, or keep those seats in the review.
        </div>
      )}
      <div className="modal-body review-body">
        {tab === 'changed' && (
          <>
            <div className="row-between sticky-bar">
              <span className="muted">{result.replan
                ? 'This sheet re-plans its tables, so its own guests take the sheet\'s tables by default (other lists and head-table guests keep their seats).'
                : 'For each difference choose what to keep. Seats already set in the app are kept by default, unless the sheet now fills that table with other people.'}</span>
              <span className="btn-group">
                <button className="btn btn-sm" onClick={() => setAll('app')}>Keep all app</button>
                <button className="btn btn-sm" onClick={() => setAll('file')}>Use all file</button>
                <button className="btn btn-sm" onClick={() => setAllTable('app')}>Keep all seats</button>
                <button className="btn btn-sm" onClick={sheetSeats} title="Use this sheet's tables for its own guests (other lists and head-table guests keep their seats)">Seats from sheet</button>
              </span>
            </div>
            {result.changed.length === 0 && <div className="empty">No conflicts with what is already in the app.</div>}
            {result.changed.map((ch, i) => (
              <div key={ch.guest.id} className="diff-card">
                <div className="diff-title">
                  <b>{displayName(ch.guest) === 'TBD' ? `TBD → ${recName(ch.rec)}` : displayName(ch.guest)}</b>
                  <span className="muted"> · {affLabel(ch.guest.affiliation)}</span>
                </div>
                <table className="diff-table">
                  <thead><tr><th>Field</th><th>In app</th><th>In file</th></tr></thead>
                  <tbody>
                    {ch.diffs.map((d) => {
                      const k = `${i}:${d.field}`
                      return (
                        <tr key={d.field}>
                          <td>{FIELD_LABELS[d.field]}</td>
                          <td className={choices[k] === 'app' ? 'pick' : ''} onClick={() => setChoices((c) => ({ ...c, [k]: 'app' }))}>
                            <label><input type="radio" checked={choices[k] === 'app'} onChange={() => {}} /> {fmt(d.field, d.app)}</label>
                          </td>
                          <td className={choices[k] === 'file' ? 'pick' : ''} onClick={() => setChoices((c) => ({ ...c, [k]: 'file' }))}>
                            <label><input type="radio" checked={choices[k] === 'file'} onChange={() => {}} /> {fmt(d.field, d.file)}{d.field === 'table_id' && d.fileSeat ? ` (seat ${d.fileSeat})` : ''}</label>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            ))}
          </>
        )}

        {tab === 'added' && (
          <>
            <div className="row-between sticky-bar">
              <span className="muted">New people in the file. Unticked rows are skipped.{dupCount > 0 && <> <b className="warn-text">{dupCount} look like someone already listed</b> — choose what to do in the last column.</>}</span>
              <span className="btn-group">
                <button className="btn btn-sm" onClick={() => setAddSel(new Set(result.added.map((_, i) => i)))}>Select all</button>
                <button className="btn btn-sm" onClick={() => setAddSel(new Set())}>None</button>
              </span>
            </div>
            {result.added.length === 0 && <div className="empty">Nobody new.</div>}
            <table className="list-table">
              <tbody>
                {result.added.map((r, i) => (
                  <tr key={i} className={addSel.has(i) ? '' : 'off'}>
                    <td><input type="checkbox" checked={addSel.has(i)} onChange={() => setAddSel((s) => { const n = new Set(s); n.has(i) ? n.delete(i) : n.add(i); return n })} /></td>
                    <td><b>{recName(r)}</b>{r.chinese_name ? ` ${r.chinese_name}` : ''}</td>
                    <td>{affLabel(r.affiliation)}{r.original_company ? <span className="muted small"> ({r.original_company})</span> : ''}</td>
                    <td>{r.category}{r.pending ? ' (pending)' : ''}{notDinner(r) ? <span className="pill pill-nodinner" title="Added to the guest list without a table"> not at dinner</span> : ''}</td>
                    <td>{r.table_id ? <span className="chip">{r.table_id}{r.seat ? `-${r.seat}` : ''}</span> : <span className="muted">no table</span>}</td>
                    <td className="dupe-cell">
                      {r.possibleDupe && (() => {
                        const d = r.possibleDupe; const g = d.guest
                        const where = d.inFile ? 'earlier in this file' : `${affLabel(g.affiliation)}, ${g.table_id ? `table ${g.table_id}` : 'unseated'}${g.list_owner ? `, ${g.list_owner}'s list` : ''}`
                        return (
                          <div className="dupe-pick">
                            <span className="dupe-label" title={d.reasons.join(' · ')}>≈ {displayName(g)} ({where})</span>
                            <select className="input input-sm" value={dupAction[i]} onChange={(e) => setDupAction((a) => ({ ...a, [i]: e.target.value }))}>
                              {!d.inFile && <option value="link">Same person — keep {g.table_id ? `their seat at ${g.table_id}` : 'them unseated'}</option>}
                              {!d.inFile && r.table_id && r.table_id !== g.table_id && <option value="link-move">Same person — move to {r.table_id}{r.seat ? `-${r.seat}` : ''}</option>}
                              <option value="new">Different person — add</option>
                              <option value="skip">Skip this row</option>
                            </select>
                          </div>
                        )
                      })()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}

        {tab === 'missing' && (
          <>
            <p className="muted">Guests that came from an earlier import but are not in this file. Ticked rows are removed: we pre-tick people whose seat the file now gives to someone else, and TBD seats the file no longer reserves. Untick anyone to keep them (a partial file will list many here).</p>
            {result.missing.length > 0 && !showMissing && <button className="btn btn-sm" onClick={() => setShowMissing(true)}>Show {result.missing.length} guests</button>}
            {showMissing && (
              <table className="list-table">
                <tbody>
                  {result.missing.map((g) => (
                    <tr key={g.id} className={removeSel.has(g.id) ? 'remove' : ''}>
                      <td><input type="checkbox" checked={removeSel.has(g.id)} onChange={() => setRemoveSel((s) => { const n = new Set(s); n.has(g.id) ? n.delete(g.id) : n.add(g.id); return n })} /></td>
                      <td><b>{displayName(g)}</b></td><td>{affLabel(g.affiliation)}</td><td>{g.table_id ? `${g.table_id}${g.seat ? '-' + g.seat : ''}` : '—'}</td>
                      <td className="muted small">{g.replacedBy ? `file seats ${[g.replacedBy.first_name, g.replacedBy.last_name].filter(Boolean).join(' ') || 'TBD'} here` : g.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </>
        )}
      </div>

      <div className="modal-foot">
        <button className="btn btn-danger-ghost" onClick={dismiss} disabled={busy}>Discard import</button>
        <span className="grow" />
        <span className="muted small">{result.added.filter((_, i) => addSel.has(i) && dupAction[i] === 'new').length} to add · {result.added.filter((_, i) => addSel.has(i) && String(dupAction[i]).startsWith('link')).length} linked · {overrideCount} overrides · {removeSel.size} to remove · current seating is saved to History first</span>
        <button className="btn" onClick={onClose}>Decide later</button>
        <button className="btn btn-primary" onClick={apply} disabled={busy}>{busy ? 'Applying…' : 'Apply selected'}</button>
      </div>
    </>
  )
}

export default function ImportModal({ batch: initialBatch, onClose }) {
  const [batch, setBatch] = useState(initialBatch || null)
  const [records, setRecords] = useState(null)
  const [err, setErr] = useState('')

  useEffect(() => {
    if (initialBatch && !records) backend.getBatchRows(initialBatch.id).then(setRecords).catch((e) => setErr(e.message))
  }, [initialBatch, records])

  return (
    <Backdrop onClose={onClose}>
      <div className="modal modal-wide">
        <div className="modal-head">
          <h3>{batch ? `Review import — ${batch.label}` : 'Import guest list'}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        {err && <p className="bad pad">{err}</p>}
        {!batch && <UploadStep onClose={onClose} onStaged={(b, recs) => { setBatch(b); setRecords(recs) }} />}
        {batch && !records && !err && <div className="modal-body">Loading…</div>}
        {batch && records && <ReviewStep batch={batch} records={records} onClose={onClose} />}
      </div>
    </Backdrop>
  )
}
