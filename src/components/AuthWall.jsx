// Sign-in wall: nothing behind it renders (or loads data) until the person is signed in
// AND their email is on the team allow-list (public.team_members).
import { useEffect, useState } from 'react'
import { supabase, isDemo, isMisconfigured, authLink, authLinkType, checkMembership, getMyProfile, setMyName, cleanAuthUrl } from '../lib/backend.js'

function Card({ title, subtitle, children }) {
  return (
    <div className="login-wrap">
      <div className="login">
        <img className="brand-logo lg" src="/cgcc-chicago-logo.png" alt="China General Chamber of Commerce-USA Chicago" />
        <h1>{title}</h1>
        {subtitle && <p className="muted">{subtitle}</p>}
        {children}
      </div>
    </div>
  )
}

const EVENT = 'CGCC Chicago Annual Gala · Crystal Ballroom · Dec 8, 2026'

function linkErrorMessage(e) {
  if (!e) return ''
  if (e.code === 'otp_expired' || /expired|invalid/i.test(e.description)) {
    return 'That invitation or reset link has expired or was already used. Email security filters sometimes open links before you do. Ask an organizer to resend your invite, or use "Forgot password?" below.'
  }
  return `That link didn't work (${e.description || e.code}). Ask an organizer to resend it.`
}

function SignIn({ linkError }) {
  const [mode, setMode] = useState('signin') // signin | forgot | sent
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [notice, setNotice] = useState(() => linkErrorMessage(linkError))
  const [busy, setBusy] = useState(false)

  const signIn = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password })
    if (error) setErr(error.message === 'Invalid login credentials' ? 'Email or password is incorrect.' : error.message)
    setBusy(false)
  }
  const sendReset = async (e) => {
    e.preventDefault()
    setBusy(true); setErr('')
    const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: window.location.origin + '/' })
    setBusy(false)
    if (error) setErr(error.message)
    else setMode('sent')
  }

  if (mode === 'sent') {
    return (
      <Card title="Check your email" subtitle={`If ${email} has an account, a link to set a new password is on its way.`}>
        <button className="btn" onClick={() => setMode('signin')}>Back to sign in</button>
      </Card>
    )
  }
  if (mode === 'forgot') {
    return (
      <Card title="Reset password" subtitle="We'll email you a link to choose a new password.">
        <form onSubmit={sendReset} className="login-form">
          <label>Email<input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
          {err && <p className="bad">{err}</p>}
          <button className="btn btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send reset link'}</button>
          <button type="button" className="link center" onClick={() => setMode('signin')}>Back to sign in</button>
        </form>
      </Card>
    )
  }
  return (
    <Card title="Gala Seating" subtitle={EVENT}>
      {notice && <div className="notice" role="alert">{notice}</div>}
      <form onSubmit={signIn} className="login-form">
        <label>Email<input className="input" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus /></label>
        <label>Password<input className="input" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        {err && <p className="bad">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <button type="button" className="link center" onClick={() => { setErr(''); setNotice(''); setMode('forgot') }}>Forgot password?</button>
      </form>
      <p className="muted small">Access is by invitation from the event organizers.</p>
    </Card>
  )
}

function SetPassword({ kind, onDone }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async (e) => {
    e.preventDefault()
    if (pw.length < 8) return setErr('Use at least 8 characters.')
    if (pw !== pw2) return setErr("Passwords don't match.")
    setBusy(true); setErr('')
    const { error } = await supabase.auth.updateUser({ password: pw })
    setBusy(false)
    if (error) setErr(error.message)
    else onDone()
  }
  return (
    <Card title={kind === 'invite' ? 'Welcome — set your password' : 'Choose a new password'} subtitle={EVENT}>
      <form onSubmit={submit} className="login-form">
        <label>New password<input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} required autoFocus /></label>
        <label>Confirm password<input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} required /></label>
        {err && <p className="bad">{err}</p>}
        <button className="btn btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
      </form>
    </Card>
  )
}

function AcceptLink({ type, tokenHash, onDone }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const go = async () => {
    setBusy(true); setErr(null)
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type })
    setBusy(false)
    cleanAuthUrl()
    if (error) setErr({ code: error.code || 'otp_expired', description: error.message })
    else onDone(type)
  }
  if (err) return <SignIn linkError={err} />
  return (
    <Card title={type === 'invite' ? "You're invited" : 'Reset your password'} subtitle={EVENT}>
      <p>{type === 'invite' ? 'Join the CGCC Chicago gala seating team. Next you\'ll choose a password.' : 'Continue to choose a new password.'}</p>
      <button className="btn btn-primary" onClick={go} disabled={busy}>{busy ? 'Checking link…' : type === 'invite' ? 'Accept invitation' : 'Continue'}</button>
    </Card>
  )
}

/** children: (session) => ReactNode */
export default function AuthWall({ children }) {
  const [session, setSession] = useState(undefined)
  const [needsPassword, setNeedsPassword] = useState(authLinkType)
  const [pendingLink, setPendingLink] = useState(authLink.tokenHash ? authLink : null)
  const [linkError] = useState(() => {
    if (authLink.error) cleanAuthUrl()
    return authLink.error
  })
  const [member, setMember] = useState(undefined) // undefined = checking, true/false, or Error
  const [profile, setProfile] = useState(null)

  useEffect(() => {
    if (!supabase) return
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data: sub } = supabase.auth.onAuthStateChange((event, s) => {
      if (event === 'PASSWORD_RECOVERY') setNeedsPassword('recovery')
      setSession(s)
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  // Clean the token out of the address bar once the client has read it
  useEffect(() => {
    if (session && window.location.hash.includes('access_token')) cleanAuthUrl()
  }, [session])

  const userId = session?.user?.id
  useEffect(() => {
    if (!userId) { setMember(undefined); return }
    let alive = true
    setMember(undefined)
    checkMembership().then((ok) => alive && setMember(ok)).catch((e) => alive && setMember(e))
    getMyProfile().then((p) => alive && setProfile(p))
    return () => { alive = false }
  }, [userId])

  if (isDemo) return children(null, null)
  if (isMisconfigured) {
    return (
      <Card title="Gala Seating" subtitle={EVENT}>
        <p className="bad">This site isn't connected to its database yet, so sign-in is unavailable.</p>
        <p className="muted small">Admin: set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in Render and redeploy.</p>
      </Card>
    )
  }
  if (session === undefined) return <div className="loading">Loading…</div>
  if (pendingLink) {
    return <AcceptLink type={pendingLink.type} tokenHash={pendingLink.tokenHash}
      onDone={(t) => { setNeedsPassword(t); setPendingLink(null) }} />
  }
  if (!session) return <SignIn linkError={linkError} />
  if (needsPassword) return <SetPassword kind={needsPassword} onDone={() => setNeedsPassword(null)} />
  if (member === undefined) return <div className="loading">Checking access…</div>
  if (member !== true) {
    return (
      <Card title="Access pending" subtitle={`Signed in as ${session.user.email}`}>
        {member instanceof Error
          ? <p className="bad">Couldn't verify access: {member.message}</p>
          : <p>Your account isn't on the seating team list yet. Ask an organizer to add your email, then sign in again.</p>}
        <button className="btn" onClick={() => supabase.auth.signOut()}>Sign out</button>
      </Card>
    )
  }
  const account = {
    profile,
    async saveName(name) {
      await setMyName(name)
      setProfile((p) => ({ ...(p || { email: session.user.email }), name: name.trim() || null }))
    },
  }
  return children(session, account)
}
