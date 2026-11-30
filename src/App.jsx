import { useEffect, useState } from 'react'
import { NavLink, Route, Routes, Navigate } from 'react-router-dom'
import { supabase, isDemo } from './lib/backend.js'
import { DataProvider, useData } from './lib/store.jsx'
import PlanPage from './pages/PlanPage.jsx'
import ListPage from './pages/ListPage.jsx'
import GuestModal from './components/GuestModal.jsx'
import ImportModal from './components/ImportModal.jsx'

function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setErr(error.message)
    setBusy(false)
  }
  return (
    <div className="login-wrap">
      <form className="login" onSubmit={submit}>
        <div className="brand-mark">CGCC</div>
        <h1>Gala Seating</h1>
        <p className="muted">Chicago Annual Gala · Crystal Ballroom · Dec 8, 2026</p>
        <label>Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Password<input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {err && <p className="bad">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <p className="muted small">Accounts are created by the event admin.</p>
      </form>
    </div>
  )
}

function Shell({ session }) {
  const { loading, error, batches, reload } = useData()
  const [guestModal, setGuestModal] = useState(null) // {} for new, guest for edit
  const [importModal, setImportModal] = useState(null) // { batch? }
  const pending = batches[0]

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          <span className="brand-mark sm">CGCC</span>
          <div>
            <div className="brand-title">Gala Seating</div>
            <div className="brand-sub">Crystal Ballroom · Dec 8, 2026</div>
          </div>
        </div>
        <nav>
          <NavLink to="/" end>Floor plan</NavLink>
          <NavLink to="/tables">Table list</NavLink>
        </nav>
        <div className="top-actions">
          <button className="btn btn-sm" onClick={() => setImportModal({})}>Import list</button>
          <button className="btn btn-sm btn-primary" onClick={() => setGuestModal({})}>+ Add guest</button>
          {session && (
            <span className="user">
              {session.user.email}
              <button className="link" onClick={() => supabase.auth.signOut()}>Sign out</button>
            </span>
          )}
        </div>
      </header>

      {isDemo && <div className="banner banner-demo no-print">Demo mode — data stays in this browser only. Set <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to share it with the team.</div>}
      {pending && (
        <div className="banner banner-import no-print">
          <span>Import waiting for review: <b>{pending.label}</b> ({pending.row_count} rows){batches.length > 1 ? ` + ${batches.length - 1} more` : ''}</span>
          <button className="btn btn-sm btn-primary" onClick={() => setImportModal({ batch: pending })}>Review differences</button>
        </div>
      )}
      {error && <div className="banner banner-error">Could not load data: {error}</div>}

      <main>
        {loading ? <div className="loading">Loading…</div> : (
          <Routes>
            <Route path="/" element={<PlanPage onAddGuest={() => setGuestModal({})} onEditGuest={setGuestModal} />} />
            <Route path="/tables" element={<ListPage onEditGuest={setGuestModal} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>

      {guestModal && <GuestModal guest={guestModal.id ? guestModal : null} onClose={() => setGuestModal(null)} />}
      {importModal && <ImportModal batch={importModal.batch} onClose={() => { setImportModal(null); reload() }} />}
    </div>
  )
}

export default function App() {
  const [session, setSession] = useState(undefined)

  useEffect(() => {
    if (isDemo) { setSession(null); return }
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => sub.subscription.unsubscribe()
  }, [])

  if (session === undefined) return <div className="loading">Loading…</div>
  if (!isDemo && !session) return <Login />
  return (
    <DataProvider key={session?.user?.id || 'demo'}>
      <Shell session={session} />
    </DataProvider>
  )
}
