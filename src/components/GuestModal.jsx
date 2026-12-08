import { useEffect, useMemo, useRef, useState } from 'react'
import Backdrop from './Backdrop.jsx'
import VipStar from './Vip.jsx'
import OwnerTag, { HeadTag } from './Owner.jsx'
import { useData, displayName, affLabel } from '../lib/store.jsx'
import { findSimilarGuests, findTbdSeats, normName } from '../lib/similar.js'
import { ProfileEditor } from './Profile.jsx'

const EMPTY = {
  first_name: '', last_name: '', chinese_name: '', affiliation: '', job_title: '', email: '', phone: '',
  original_company: '', list_owner: '', category: '', pending: false, attending_dinner: true, vip_cocktail: false, members_meeting: false, head_table: false, table_id: '', notes: '',
}
const CATEGORIES = ['Sponsor', 'Member', 'Chinese Delegation', 'Press', 'Special guest', 'Eventbrite Registrant', 'Exhibitor', 'Staff', 'Volunteer', 'Photographer']

export default function GuestModal({ guest, onClose, onOpenGuest }) {
  const { guests, tables, stats, addGuest, updateGuest, deleteGuests } = useData()
  const isNew = !guest?.id
  const [f, setF] = useState(() => ({ ...EMPTY, ...(guest || {}), table_id: guest?.table_id || '', attending_dinner: guest?.attending_dinner !== false }))
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const affiliations = useMemo(() => [...new Set(guests.map((g) => g.affiliation).filter(Boolean))].sort(), [guests])
  const ownerOptions = useMemo(() => [...new Set(['Jie', 'Ray', ...guests.map((g) => g.list_owner).filter(Boolean)])], [guests])
  const origCompanies = useMemo(() => [...new Set(guests.map((g) => g.original_company).filter(Boolean))].sort(), [guests])
  const categories = useMemo(() => [...new Set([...CATEGORIES, ...guests.map((g) => g.category).filter(Boolean)])], [guests])

  // ── Possible duplicates ──
  const identity = [f.first_name, f.last_name, f.chinese_name, f.email, f.affiliation].map(normName).join('|')
  const original = guest ? [guest.first_name, guest.last_name, guest.chinese_name, guest.email, guest.affiliation].map(normName).join('|') : ''
  const checkDupes = isNew || identity !== original // editing: only when the name/email/company changed
  const matches = useMemo(
    () => (checkDupes ? findSimilarGuests(f, guests, guest?.id) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [identity, guests, checkDupes],
  )
  const named = !!(f.first_name.trim() || f.last_name.trim())
  const tbdSeats = useMemo(
    () => (isNew && named && f.attending_dinner !== false ? findTbdSeats(f.affiliation, guests) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isNew, named, f.affiliation, f.attending_dinner, guests],
  )
  const [asking, setAsking] = useState(false) // submit pressed while a possible duplicate is shown
  useEffect(() => { setAsking(false) }, [identity])
  const dupRef = useRef(null)

  const buildRec = () => ({
    first_name: f.first_name.trim(), last_name: f.last_name.trim(), chinese_name: (f.chinese_name || '').trim(),
    affiliation: f.affiliation.trim() || 'TBD', original_company: (f.original_company || '').trim(), list_owner: (f.list_owner || '').trim(), job_title: (f.job_title || '').trim(), email: (f.email || '').trim().toLowerCase(), phone: (f.phone || '').trim(),
    category: (f.category || '').trim(), pending: f.pending, vip_cocktail: f.vip_cocktail, members_meeting: f.members_meeting,
    attending_dinner: f.attending_dinner !== false,
    head_table: !!f.head_table,
    table_id: f.attending_dinner === false ? null : f.table_id || null, notes: f.notes?.trim() || '',
  })

  const fillTbd = async (tbd) => {
    const { table_id, ...rest } = buildRec()
    await updateGuest(tbd.id, { ...rest, table_id: tbd.table_id, seat: tbd.seat })
    onClose()
  }

  const save = async (e) => {
    e.preventDefault()
    if (matches.length && !asking) {
      setAsking(true)
      setTimeout(() => dupRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 0)
      return
    }
    const rec = buildRec()
    if (isNew) await addGuest(rec)
    else await updateGuest(guest.id, rec)
    onClose()
  }

  return (
    <Backdrop onClose={onClose}>
      <form className="modal" onSubmit={save}>
        <div className="modal-head">
          <h3>{isNew ? 'Add guest' : <>Edit {displayName(guest)} <VipStar g={guest} /> <OwnerTag owner={guest.list_owner} /> <HeadTag g={guest} /></>}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="grid2">
          <label>First name<input className="input" value={f.first_name} onChange={set('first_name')} autoFocus /></label>
          <label>Last name<input className="input" value={f.last_name} onChange={set('last_name')} /></label>
          <label>Chinese name<input className="input" value={f.chinese_name || ''} onChange={set('chinese_name')} /></label>
          <label>Affiliation / company
            <input className="input" list="aff-list" value={f.affiliation} onChange={set('affiliation')} placeholder="TBD (leave blank if not known yet)" />
            <datalist id="aff-list">{affiliations.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label>Original company <span className="hint-inline">if different from the affiliation they sit with</span>
            <input className="input" list="orig-list" value={f.original_company || ''} onChange={set('original_company')} placeholder="e.g. Taft Law" />
            <datalist id="orig-list">{origCompanies.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label>Guest list (whose guest) <OwnerTag owner={f.list_owner} />
            <input className="input" list="owner-opts" value={f.list_owner || ''} onChange={set('list_owner')} placeholder="e.g. Jie or Ray" />
            <datalist id="owner-opts">{ownerOptions.map((o) => <option key={o} value={o} />)}</datalist>
          </label>
          <label>Job title<input className="input" value={f.job_title || ''} onChange={set('job_title')} /></label>
          <label>Category
            <input className="input" list="cat-list" value={f.category || ''} onChange={set('category')} />
            <datalist id="cat-list">{categories.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label>Email<input className="input" type="email" value={f.email || ''} onChange={set('email')} /></label>
          <label>Phone<input className="input" value={f.phone || ''} onChange={set('phone')} /></label>
          <label>Table
            <select className="input" value={f.attending_dinner === false ? '' : f.table_id} onChange={set('table_id')} disabled={f.attending_dinner === false}>
              <option value="">{f.attending_dinner === false ? 'Not at dinner — no table' : 'Not seated'}</option>
              {tables.map((t) => {
                const n = (stats.byTable.get(t.id) || []).filter((g) => g.id !== guest?.id).length
                return <option key={t.id} value={t.id}>{t.id} — {t.capacity - n} open</option>
              })}
            </select>
          </label>
          <label>Notes<input className="input" value={f.notes || ''} onChange={set('notes')} placeholder="Dietary, VIP, etc." /></label>
        </div>
        {matches.length > 0 && (
          <div ref={dupRef} className={`dup-box ${asking ? 'asking' : ''}`} role="alert">
            <div className="dup-title">
              {asking
                ? (isNew ? 'Is this a different person? Someone similar is already on the list:' : 'Someone similar is already on the list:')
                : `Possible duplicate${matches.length > 1 ? 's' : ''} already on the list:`}
            </div>
            <ul>
              {matches.map(({ guest: g, reasons }) => (
                <li key={g.id}>
                  <div>
                    <b>{displayName(g)}</b>{g.chinese_name ? ` ${g.chinese_name}` : ''} · {affLabel(g.affiliation)}
                    {g.original_company ? ` (${g.original_company})` : ''}{' · '}{g.table_id ? `Table ${g.table_id}${g.seat ? `, seat ${g.seat}` : ''}` : 'not seated'}
                    <div className="dup-why">{reasons.join(' · ')}</div>
                  </div>
                  {onOpenGuest && <button type="button" className="btn btn-sm" onClick={() => onOpenGuest(g)}>Open</button>}
                </li>
              ))}
            </ul>
          </div>
        )}
        {tbdSeats.length > 0 && (
          <div className="dup-box tbd-box">
            <div className="dup-title">
              {affLabel(tbdSeats[0].affiliation)} has {tbdSeats.length} unnamed TBD seat{tbdSeats.length > 1 ? 's' : ''}
              {' '}({tbdSeats.slice(0, 4).map((t) => (t.table_id ? `${t.table_id}${t.seat ? '-' + t.seat : ''}` : 'unseated')).join(', ')}{tbdSeats.length > 4 ? ', …' : ''}).
              {' '}If this person is one of them, fill that seat instead of adding a new guest.
            </div>
            <button type="button" className="btn btn-sm" onClick={() => fillTbd(tbdSeats[0])}>
              Put {[f.first_name, f.last_name].filter(Boolean).join(' ')} in TBD seat {tbdSeats[0].table_id || ''}{tbdSeats[0].seat ? '-' + tbdSeats[0].seat : ''}
            </button>
          </div>
        )}
        <div className="checks">
          <label title="Untick for guests who come to the event but not the gala dinner: they stay on the guest list without a table"><input type="checkbox" checked={f.attending_dinner !== false} onChange={set('attending_dinner')} /> Attending gala dinner</label>
          <label><input type="checkbox" checked={!!f.pending} onChange={set('pending')} /> Pending confirmation</label>
          <label><input type="checkbox" checked={!!f.vip_cocktail} onChange={set('vip_cocktail')} /> <span className="vip">★</span> VIP cocktail (VIP)</label>
          <label title="From the VIP list that sits at the head tables (L1, L2)"><input type="checkbox" checked={!!f.head_table} onChange={set('head_table')} /> Head table guest</label>
          <label><input type="checkbox" checked={!!f.members_meeting} onChange={set('members_meeting')} /> Members meeting</label>
        </div>
        {!isNew && (guest.first_name || guest.last_name) && (
          <fieldset className="profile-box">
            <legend>Program &amp; photo</legend>
            <ProfileEditor guest={guest} name={guest} />
          </fieldset>
        )}
        <div className="modal-foot">
          {!isNew && (
            <button type="button" className="btn btn-danger-ghost" onClick={async () => {
              if (confirm(`Delete ${displayName(guest)} from the guest list?`)) { await deleteGuests([guest.id]); onClose() }
            }}>Delete guest</button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">
            {asking ? (isNew ? 'Yes, add as a different person' : 'Save anyway') : isNew ? 'Add guest' : 'Save'}
          </button>
        </div>
      </form>
    </Backdrop>
  )
}
