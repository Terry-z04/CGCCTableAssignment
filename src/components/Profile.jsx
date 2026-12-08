import { useEffect, useRef, useState } from 'react'
import Backdrop from './Backdrop.jsx'
import { useData, guestKey, displayName, companyLine } from '../lib/store.jsx'
import { tableTitle } from '../lib/layout.js'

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

/** How to address the guest at check-in ("Mayor Johnson"). */
export function AddressTag({ g }) {
  const { profileFor } = useData()
  const a = profileFor(g)?.address_as
  if (!a) return null
  return <span className="addr-tag" title="How to address this guest">{a}</span>
}

/** Photo of the guest (if one was added), otherwise initials. */
export function Avatar({ g, size = 32, always = false }) {
  const { profileFor } = useData()
  const p = profileFor(g)
  if (!p?.photo && !always) return null
  const initials = displayName(g).split(/\s+/).map((w) => w[0]).filter(Boolean).slice(0, 2).join('').toUpperCase()
  return p?.photo
    ? <img className="avatar avatar-zoom" src={p.photo} alt={displayName(g)} width={size} height={size} style={{ width: size, height: size }}
        title="Click to enlarge" draggable={false} onMouseDown={(e) => e.stopPropagation()}
        onClick={(e) => { e.stopPropagation(); e.preventDefault(); openPhoto(g) }} />
    : <span className="avatar avatar-initials" style={{ width: size, height: size, fontSize: size * 0.38 }}>{initials}</span>
}

/** Resize a picture in the browser to a small JPEG data: URL (keeps the database light). */
async function toThumb(file, max = 480) {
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
  const [addr, setAddr] = useState(p?.address_as || '')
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
      {p?.photo ? <img className="avatar avatar-zoom" src={p.photo} alt="" title="Click to enlarge" style={{ width: 72, height: 72 }} onClick={() => openPhoto(guest || name)} /> : <span className="avatar avatar-initials" style={{ width: 72, height: 72, fontSize: 26 }}>{display.split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</span>}
      <div className="profile-fields">
        <label>Address as <span className="hint-inline">how to greet them at check-in, e.g. Mayor Johnson</span>
          <input className="input" value={addr} onChange={(e) => setAddr(e.target.value)} onBlur={() => addr !== (p?.address_as || '') && save({ address_as: addr.trim() || null })}
            placeholder="e.g. Consul General Wang" />
        </label>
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

/** Open the enlarged photo of a guest (from anywhere in the app). */
export const openPhoto = (g) => window.dispatchEvent(new CustomEvent('cgcc-photo', { detail: g }))

/** Enlarged photo with the guest's name, role and seat. Mounted once in the app shell. */
export function PhotoViewer() {
  const { profileFor, tableById, guests } = useData()
  const [g, setG] = useState(null)
  useEffect(() => {
    const on = (e) => setG(e.detail)
    window.addEventListener('cgcc-photo', on)
    return () => window.removeEventListener('cgcc-photo', on)
  }, [])
  if (!g) return null
  const cur = (g.id && guests.find((x) => x.id === g.id)) || g // latest seat after moves
  const p = profileFor(cur)
  if (!p?.photo) return null
  const t = cur.table_id && tableById.get(cur.table_id)
  return (
    <Backdrop onClose={() => setG(null)}>
      <figure className="photo-view" onClick={() => setG(null)} title="Click to close">
        <img src={p.photo} alt={displayName(cur)} />
        <figcaption>
          <b>{displayName(cur)}</b>{cur.chinese_name && <span className="cn"> {cur.chinese_name}</span>}
          {p.address_as && <div className="photo-addr">Address as: <b>{p.address_as}</b></div>}
          {p.program_role && <div className="photo-role">{p.program_role}</div>}
          <div className="photo-sub">
            {t ? `${tableTitle(t)}${cur.seat ? ` · seat ${cur.seat}` : ''}` : cur.attending_dinner === false ? 'Not at dinner' : 'Unseated'}
            {companyLine(cur) && ` · ${companyLine(cur)}`}
          </div>
        </figcaption>
      </figure>
    </Backdrop>
  )
}
