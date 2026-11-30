// Lets a signed-in team member replace the temporary password an organizer gave them.
// Works without any email set up.
import { useState } from 'react'
import { supabase } from '../lib/backend.js'

export default function ChangePasswordModal({ onClose }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setErr('Use at least 8 characters.')
    if (pw !== pw2) return setErr("Passwords don't match.")
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setErr(error.message)
    else setDone(true)
  }

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal modal-narrow" onSubmit={submit}>
        <div className="modal-head">
          <h3>Change password</h3>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">×</button>
        </div>
        {done ? (
          <div className="modal-body"><p className="ok">Password updated. Use it next time you sign in.</p></div>
        ) : (
          <div className="modal-body login-form">
            <label>New password<input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></label>
            <label>Confirm new password<input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
            {err && <p className="bad">{err}</p>}
          </div>
        )}
        <div className="modal-foot">
          <span className="grow" />
          {done
            ? <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
            : <><button type="button" className="btn" onClick={onClose}>Cancel</button>
               <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button></>}
        </div>
      </form>
    </div>
  )
}
