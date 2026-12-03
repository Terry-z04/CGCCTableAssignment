import { useEffect, useMemo, useState } from 'react'
import { useData, displayName, companyLine } from '../lib/store.jsx'
import { findDuplicatePairs, findSeatingIssues } from '../lib/issues.js'
import VipStar from '../components/Vip.jsx'
import OwnerTag, { HeadTag } from '../components/Owner.jsx'

const DISMISS_KEY = 'cgcc.notDuplicates'
export function loadDismissed() {
  try { return new Set(JSON.parse(localStorage.getItem(DISMISS_KEY) || '[]')) } catch { return new Set() }
}
function saveDismissed(set) {
  try { localStorage.setItem(DISMISS_KEY, JSON.stringify([...set])) } catch { /* private mode */ }
  window.dispatchEvent(new Event('cgcc-dismissed'))
}

/** Count shown on the "Check" tab. */
export function useIssueCount() {
  const { guests, tables } = useData()
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const on = () => setTick((t) => t + 1)
    window.addEventListener('cgcc-dismissed', on)
    return () => window.removeEventListener('cgcc-dismissed', on)
  }, [])
  return useMemo(() => {
    const dupes = findDuplicatePairs(guests, loadDismissed()).length
    const seating = findSeatingIssues(guests, tables)
      .filter((s) => s.kind !== 'unseated' && s.kind !== 'untagged')
      .reduce((n, s) => n + s.items.length, 0)
    return dupes + seating
  }, [guests, tables, tick])
}

function GuestChip({ g, onEdit }) {
  return (
    <button className="check-guest" onClick={() => onEdit(g)} title="Open this guest">
      <span className="check-guest-name">{displayName(g)}<VipStar g={g} />{g.chinese_name && <span className="cn">{g.chinese_name}</span>}<OwnerTag owner={g.list_owner} /><HeadTag g={g} /></span>
      <span className="sub">{companyLine(g)}{g.email ? ` · ${g.email}` : ''}</span>
      <span className={`chip ${g.table_id ? '' : 'chip-none'}`}>{g.table_id ? `${g.table_id}${g.seat ? `-${g.seat}` : ''}` : g.attending_dinner === false ? 'no dinner' : '—'}</span>
    </button>
  )
}

export default function CheckPage({ onEditGuest }) {
  const { guests, tables } = useData()
  const [dismissed, setDismissed] = useState(loadDismissed)
  const [showDismissed, setShowDismissed] = useState(false)

  const dupes = useMemo(() => findDuplicatePairs(guests, showDismissed ? new Set() : dismissed), [guests, dismissed, showDismissed])
  const seating = useMemo(() => findSeatingIssues(guests, tables), [guests, tables])

  const toggle = (key) => {
    const next = new Set(dismissed)
    next.has(key) ? next.delete(key) : next.add(key)
    setDismissed(next)
    saveDismissed(next)
  }
  const across = (p) => (p.a.list_owner || '') !== (p.b.list_owner || '')

  return (
    <div className="check-page">
      <section className="check-section">
        <div className="check-head">
          <h2>Possible duplicates <span className="badge">{dupes.length}</span></h2>
          <label className="check"><input type="checkbox" checked={showDismissed} onChange={(e) => setShowDismissed(e.target.checked)} /> Show pairs marked “different people” ({dismissed.size})</label>
        </div>
        <p className="hint">The same or a very similar person entered twice, within one list or across Jie’s and Ray’s lists. Open a guest to edit or delete the extra one, or mark the pair as different people.</p>
        {dupes.length === 0 && <div className="empty">No possible duplicates.</div>}
        {dupes.map((p) => (
          <div key={p.key} className={`check-pair ${dismissed.has(p.key) ? 'dismissed' : ''}`}>
            <div className="check-why">
              <b>{p.reasons.join(' · ')}</b>
              <span className="muted">{across(p) ? `across lists (${p.a.list_owner || '—'} / ${p.b.list_owner || '—'})` : `within ${p.a.list_owner ? `${p.a.list_owner}'s list` : 'the same list'}`}</span>
            </div>
            <GuestChip g={p.a} onEdit={onEditGuest} />
            <GuestChip g={p.b} onEdit={onEditGuest} />
            <button className="btn btn-sm" onClick={() => toggle(p.key)}>{dismissed.has(p.key) ? 'Undo' : 'Different people'}</button>
          </div>
        ))}
      </section>

      {seating.map((s) => (
        <section key={s.kind} className="check-section">
          <div className="check-head"><h2>{s.title} <span className={`badge ${s.items.length && !['unseated', 'untagged'].includes(s.kind) ? 'badge-warn' : ''}`}>{s.items.length}</span></h2></div>
          <p className="hint">{s.help}</p>
          {s.items.length === 0 ? <div className="empty">None.</div> : s.items.map((it, i) => (
            <div key={i} className="check-item">
              {it.text && <div className="check-why"><b>{it.text}</b></div>}
              <div className="check-guests">{it.guests.map((g) => <GuestChip key={g.id} g={g} onEdit={onEditGuest} />)}</div>
            </div>
          ))}
        </section>
      ))}
      <p className="hint">“Different people” is remembered in this browser only.</p>
    </div>
  )
}
