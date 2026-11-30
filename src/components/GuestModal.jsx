import { useMemo, useState } from 'react'
import { useData, displayName } from '../lib/store.jsx'

const EMPTY = {
  first_name: '', last_name: '', chinese_name: '', affiliation: '', job_title: '', email: '', phone: '',
  category: '', pending: false, vip_cocktail: false, members_meeting: false, table_id: '', notes: '',
}
const CATEGORIES = ['Sponsor', 'Member', 'Chinese Delegation', 'Press', 'Special guest', 'Eventbrite Registrant', 'Exhibitor', 'Staff', 'Volunteer', 'Photographer']

export default function GuestModal({ guest, onClose }) {
  const { guests, tables, stats, addGuest, updateGuest, deleteGuests } = useData()
  const isNew = !guest?.id
  const [f, setF] = useState(() => ({ ...EMPTY, ...(guest || {}), table_id: guest?.table_id || '' }))
  const set = (k) => (e) => setF((s) => ({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))

  const affiliations = useMemo(() => [...new Set(guests.map((g) => g.affiliation).filter(Boolean))].sort(), [guests])
  const categories = useMemo(() => [...new Set([...CATEGORIES, ...guests.map((g) => g.category).filter(Boolean)])], [guests])

  const save = async (e) => {
    e.preventDefault()
    const rec = {
      first_name: f.first_name.trim(), last_name: f.last_name.trim(), chinese_name: f.chinese_name.trim(),
      affiliation: f.affiliation.trim(), job_title: f.job_title.trim(), email: f.email.trim().toLowerCase(), phone: f.phone.trim(),
      category: f.category.trim(), pending: f.pending, vip_cocktail: f.vip_cocktail, members_meeting: f.members_meeting,
      table_id: f.table_id || null, notes: f.notes?.trim() || '',
    }
    if (isNew) await addGuest(rec)
    else await updateGuest(guest.id, rec)
    onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal" onSubmit={save}>
        <div className="modal-head">
          <h3>{isNew ? 'Add guest' : `Edit ${displayName(guest)}`}</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="grid2">
          <label>First name<input className="input" value={f.first_name} onChange={set('first_name')} autoFocus /></label>
          <label>Last name<input className="input" value={f.last_name} onChange={set('last_name')} /></label>
          <label>Chinese name<input className="input" value={f.chinese_name || ''} onChange={set('chinese_name')} /></label>
          <label>Affiliation / company
            <input className="input" list="aff-list" value={f.affiliation} onChange={set('affiliation')} required />
            <datalist id="aff-list">{affiliations.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label>Job title<input className="input" value={f.job_title || ''} onChange={set('job_title')} /></label>
          <label>Category
            <input className="input" list="cat-list" value={f.category || ''} onChange={set('category')} />
            <datalist id="cat-list">{categories.map((a) => <option key={a} value={a} />)}</datalist>
          </label>
          <label>Email<input className="input" type="email" value={f.email || ''} onChange={set('email')} /></label>
          <label>Phone<input className="input" value={f.phone || ''} onChange={set('phone')} /></label>
          <label>Table
            <select className="input" value={f.table_id} onChange={set('table_id')}>
              <option value="">Not seated</option>
              {tables.map((t) => {
                const n = (stats.byTable.get(t.id) || []).filter((g) => g.id !== guest?.id).length
                return <option key={t.id} value={t.id}>{t.id} — {t.capacity - n} open</option>
              })}
            </select>
          </label>
          <label>Notes<input className="input" value={f.notes || ''} onChange={set('notes')} placeholder="Dietary, VIP, etc." /></label>
        </div>
        <div className="checks">
          <label><input type="checkbox" checked={!!f.pending} onChange={set('pending')} /> Pending confirmation</label>
          <label><input type="checkbox" checked={!!f.vip_cocktail} onChange={set('vip_cocktail')} /> VIP cocktail</label>
          <label><input type="checkbox" checked={!!f.members_meeting} onChange={set('members_meeting')} /> Members meeting</label>
        </div>
        <div className="modal-foot">
          {!isNew && (
            <button type="button" className="btn btn-danger-ghost" onClick={async () => {
              if (confirm(`Delete ${displayName(guest)} from the guest list?`)) { await deleteGuests([guest.id]); onClose() }
            }}>Delete guest</button>
          )}
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary">{isNew ? 'Add guest' : 'Save'}</button>
        </div>
      </form>
    </div>
  )
}
