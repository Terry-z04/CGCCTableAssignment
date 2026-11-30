// Signed-in user's name in the top bar; click it for Edit name / Change password / Sign out.
import { useRef, useState } from 'react'
import { supabase, displayNameFor } from '../lib/backend.js'
import { useClickOutside } from '../lib/useDismiss.js'
import Backdrop from './Backdrop.jsx'

const initials = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?'

function NameModal({ current, onSave, onClose }) {
  const [name, setName] = useState(current || '')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await onSave(name); onClose() } catch (ex) { setErr(ex.message) } finally { setBusy(false) }
  }
  return (
    <Backdrop onClose={onClose}>
      <form className="modal modal-narrow" onSubmit={submit}>
        <div className="modal-head">
          <h3>Your name</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="modal-body login-form">
          <label>Name shown in the app<input className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus maxLength={80} /></label>
          {err && <p className="bad">{err}</p>}
        </div>
        <div className="modal-foot">
          <span className="grow" />
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Backdrop>
  )
}

export default function UserMenu({ session, account, onChangePassword }) {
  const [open, setOpen] = useState(false)
  const [editName, setEditName] = useState(false)
  const ref = useRef(null)
  useClickOutside(ref, () => setOpen(false))
  const name = displayNameFor(session, account?.profile)
  const email = session.user.email

  return (
    <div className="user-menu" ref={ref}>
      <button className="user-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="menu" aria-expanded={open}>
        <span className="avatar" aria-hidden>{initials(name)}</span>
        <span className="user-name">{name}</span>
        <span className={`caret ${open ? 'open' : ''}`} aria-hidden>▾</span>
      </button>
      {open && (
        <div className="menu" role="menu">
          <div className="menu-head">
            <div className="menu-name">{name}</div>
            <div className="menu-email">{email}</div>
          </div>
          <button role="menuitem" onClick={() => { setOpen(false); setEditName(true) }}>Edit name</button>
          <button role="menuitem" onClick={() => { setOpen(false); onChangePassword() }}>Change password</button>
          <div className="menu-sep" />
          <button role="menuitem" className="danger" onClick={() => supabase.auth.signOut()}>Sign out</button>
        </div>
      )}
      {editName && <NameModal current={account?.profile?.name || name} onSave={account.saveName} onClose={() => setEditName(false)} />}
    </div>
  )
}
