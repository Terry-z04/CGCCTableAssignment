import { useRef, useState } from 'react'
import { useData, guestKey, displayName } from '../lib/store.jsx'

/** Short label for a program role ("Moderator — U.S.–China Ambassadors Forum" → "Moderator"). */
export function roleLabel(role) {
  if (!role) return ''
  if (/master of ceremonies|\bMC\b/i.test(role)) return 'MC'
  if (/award recipient|recipient/i.test(role)) return 'Award'
  if (/moderator/i.test(role)) return 'Moderator'
  if (/panel|fireside/i.test(role)) return 'Panelist'
  if (/present/i.test(role) && !/remarks|address/i.test(role)) return 'Presenter'
  return 'Speaker'
}

/** Speaker / MC / panelist / award tag from the guest's program role. */
export function RoleTag({ g }) {
  const { profileFor } = useData()
  const p = profileFor(g)
  if (!p?.program_role) return null
  return <span className="role-tag" title={p.program_role}>{roleLabel(p.program_role)}</span>
}

/** Photo of the guest (if one was added), otherwise initials. */
export function Avatar({ g, size = 32, always = false }) {
  const { profileFor } = useData()
  const p = profileFor(g)
  if (!p?.photo && !always) return null
  const initials = displayName(g).split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  return p?.photo
    ? <img className="avatar" src={p.photo} alt={displayName(g)} width={size} height={size} style={{ width: size, height: size }} />
    : <span className="avatar avatar-initials" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>
}

/** Resize a picture in the browser to a small JPEG data: URL (keeps the database light). */
async function toThumb(file, max = 320) {
  const img = await createImageBitmap(file)
  const scale = Math.min(1, max / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.82)
}

/** Photo + program role editor shown in the guest editor. Saves straight away (kept by name across reloads). */
export function ProfileEditor({ guest, name }) {
  const { profileFor, saveProfile, profilesMissing } = useData()
  const key = guestKey(name)
  const p = profileFor(name)
  const [role, setRole] = useState(p?.program_role || '')
  const [busy, setBusy] = useState(false)
  const fileRef = useRef(null)
  if (!key) return null
  if (profilesMissing) return <p className="hint">Photos and speaker roles need a database update: re-run <code>supabase/schema.sql</code>.</p>
  const display = [name.first_name, name.last_name].filter(Boolean).join(' ')
  const save = (patch) => saveProfile({ name_key: key, display_name: display, program_role: p?.program_role ?? null, photo: p?.photo ?? null, ...patch })
  const onFile = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    setBusy(true)
    try { await save({ photo: await toThumb(file) }) } finally { setBusy(false); e.target.value = '' }
  }
  return (
    <div className="profile-edit">
      {p?.photo ? <img className="avatar" src={p.photo} alt="" style={{ width: 72, height: 72 }} /> : <span className="avatar avatar-initials" style={{ width: 72, height: 72, fontSize: 26 }}>{display.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>}
      <div className="profile-fields">
        <label>Program role <span className="hint-inline">speaker, MC, panelist, award… (shows a tag)</span>
          <input className="input" value={role} onChange={(e) => setRole(e.target.value)} onBlur={() => role !== (p?.program_role || '') && save({ program_role: role.trim() || null })}
            placeholder="e.g. Speaker — Opening remarks" />
        </label>
        <div className="row-gap">
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={onFile} />
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => fileRef.current?.click()}>{busy ? 'Saving…' : p?.photo ? 'Change photo' : 'Add photo'}</button>
          {p?.photo && <button type="button" className="btn btn-sm" onClick={() => save({ photo: null })}>Remove photo</button>}
          {guest && <span className="hint-inline">Kept by name, so it stays when lists are reloaded.</span>}
        </div>
      </div>
    </div>
  )
}
