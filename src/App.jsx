import { useState } from 'react'
import { NavLink, Route, Routes, Navigate } from 'react-router-dom'
import { supabase, isDemo } from './lib/backend.js'
import { DataProvider, useData } from './lib/store.jsx'
import PlanPage from './pages/PlanPage.jsx'
import ListPage from './pages/ListPage.jsx'
import CheckPage, { useIssueCount } from './pages/CheckPage.jsx'
import GuestModal from './components/GuestModal.jsx'
import { PhotoViewer } from './components/Profile.jsx'
import ImportModal from './components/ImportModal.jsx'
import AuthWall from './components/AuthWall.jsx'
import ChangePasswordModal from './components/ChangePasswordModal.jsx'
import HistoryModal from './components/HistoryModal.jsx'
import { downloadSeatingExcel } from './lib/excel.js'
import UserMenu from './components/UserMenu.jsx'

function Shell({ session, account }) {
  const { loading, error, batches, reload, guests, tables, missingColumns, profiles } = useData()
  const issueCount = useIssueCount()
  const [exporting, setExporting] = useState(false)
  const exportExcel = async () => {
    setExporting(true)
    try { await downloadSeatingExcel(guests, tables, undefined, profiles) } catch (e) { alert('Excel export failed: ' + e.message) } finally { setExporting(false) }
  }
  const [guestModal, setGuestModal] = useState(null) // {} for new, guest for edit
  const [importModal, setImportModal] = useState(null) // { batch? }
  const [pwModal, setPwModal] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  // Review imports in the order they were staged (oldest first)
  const pending = [...batches].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))[0]

  return (
    <div className="app">
      <header className="topbar no-print">
        <div className="brand">
          <img className="brand-logo" src="/cgcc-chicago-logo.png" alt="China General Chamber of Commerce-USA Chicago" />
          <div>
            <div className="brand-title">Gala Seating</div>
            <div className="brand-sub">Crystal Ballroom · Dec 8, 2026</div>
          </div>
        </div>
        <nav>
          <NavLink to="/" end>Floor plan</NavLink>
          <NavLink to="/tables">Table list</NavLink>
          <NavLink to="/check">Check{issueCount > 0 && <span className="nav-badge">{issueCount}</span>}</NavLink>
        </nav>
        <div className="top-actions">
          <button className="btn btn-sm" onClick={exportExcel} disabled={exporting || loading}>{exporting ? 'Preparing…' : 'Download Excel'}</button>
          <button className="btn btn-sm" onClick={() => setHistoryOpen(true)}>History</button>
          <button className="btn btn-sm" onClick={() => setImportModal({})}>Import list</button>
          <button className="btn btn-sm btn-primary" onClick={() => setGuestModal({})}>+ Add guest</button>
          {session && <UserMenu session={session} account={account} onChangePassword={() => setPwModal(true)} />}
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
      {!isDemo && missingColumns.length > 0 && (
        <div className="banner banner-error no-print">
          The database needs an update: re-run <code>supabase/schema.sql</code> in the Supabase SQL Editor
          (missing: {missingColumns.join(', ')}). Until then guest-list tags, “not attending dinner” and head-table tags can’t be saved.
        </div>
      )}

      <main>
        {loading ? <div className="loading">Loading…</div> : (
          <Routes>
            <Route path="/" element={<PlanPage onAddGuest={() => setGuestModal({})} onEditGuest={setGuestModal} />} />
            <Route path="/tables" element={<ListPage onEditGuest={setGuestModal} />} />
            <Route path="/check" element={<CheckPage onEditGuest={setGuestModal} />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>

      {guestModal && <GuestModal key={guestModal.id || 'new'} guest={guestModal.id ? guestModal : null} onClose={() => setGuestModal(null)} onOpenGuest={setGuestModal} />}
      <PhotoViewer />
      {historyOpen && <HistoryModal onClose={() => setHistoryOpen(false)} />}
      {pwModal && <ChangePasswordModal onClose={() => setPwModal(false)} />}
      {importModal && <ImportModal batch={importModal.batch} onClose={() => { setImportModal(null); reload() }} />}
    </div>
  )
}

export default function App() {
  return (
    <AuthWall>
      {(session, account) => (
        <DataProvider key={session?.user?.id || 'demo'}>
          <Shell session={session} account={account} />
        </DataProvider>
      )}
    </AuthWall>
  )
}
