import { useState } from 'react'
import { isStudentEmail, normalizeEmail } from '../lib/studentEmail'
import { accountClient } from '../lib/supabase'

type View = 'signin' | 'signup' | 'forgot' | 'confirm'

export function Account({ demo, practice }: { demo: () => void; practice: () => void }) {
  const [view, setView] = useState<View>('signin')
  const [email,setEmail] = useState('')
  const [password,setPassword] = useState('')
  const [name,setName] = useState('')
  const [code,setCode] = useState('')
  const [busy,setBusy] = useState(false)
  const [issue,setIssue] = useState('')
  const [notice,setNotice] = useState('')
  const titles = { signin: 'Sign in', signup: 'Create an account', forgot: 'Reset your password', confirm: 'Confirm your email' }
  function show(next: View) {
    setView(next)
    setIssue('')
    setNotice('')
    setPassword('')
    setCode('')
  }
  return <div className="auth-screen">
    {view === 'signin' && <section className="auth-hero" aria-label="Welcome to LoopSwap">
      <div className="auth-glow one" aria-hidden="true" /><div className="auth-glow two" aria-hidden="true" />
      <div className="auth-brand">
        <span className="auth-brand-tile" aria-hidden="true">∞</span>
        <span><strong>LoopSwap</strong><small>AIUB Campus</small></span>
      </div>
      <p className="auth-headline">Swap skills.<br />Get unstuck.<br />Build together.</p>
      <div className="auth-ring" aria-hidden="true">
        <svg viewBox="0 0 220 108" fill="none" xmlns="http://www.w3.org/2000/svg">
          <path d="M58 26 C 90 6, 130 6, 162 26" stroke="rgba(255,255,255,0.65)" strokeDasharray="4 3" strokeLinecap="round" strokeWidth="2" />
          <path d="M157 20 L164 27 L155 29" stroke="rgba(255,255,255,0.85)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
          <path d="M164 82 C 130 102, 90 102, 56 82" stroke="rgba(255,255,255,0.65)" strokeDasharray="4 3" strokeLinecap="round" strokeWidth="2" />
          <path d="M61 88 L54 81 L63 79" stroke="rgba(255,255,255,0.85)" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        </svg>
        <span className="auth-avatar left"><b>N</b><i>Python</i></span>
        <span className="auth-avatar center"><b>R</b><i>Figma</i></span>
        <span className="auth-avatar right"><b>T</b><i>SQL</i></span>
      </div>
    </section>}
    <div className="auth-sheet">
    <h1>{titles[view]}</h1>
    {!accountClient ? <p className="notice">Accounts are unavailable. You can still try the demo.</p> : <form
      onSubmit={async e => {
        e.preventDefault()
        if (!accountClient || busy) return
        setBusy(true)
        setIssue('')
        setNotice('')
        try {
          if (view === 'forgot') {
            const { error } = await accountClient.auth.resetPasswordForEmail(email.trim(), {
              redirectTo: location.origin + '/auth/recovery',
            })
            if (error) throw error
            setNotice('If an account exists, check your email for a password reset link.')
          } else if (view === 'signup') {
            if (!isStudentEmail(email)) throw new Error('Use your @student.aiub.edu Outlook email to create an account.')
            const { data, error } = await accountClient.auth.signUp({
              email: normalizeEmail(email), password, options: { data: { display_name: name.trim() } },
            })
            if (error) throw error
            if (!data.session) {
              show('confirm')
              setNotice('Open your student Outlook inbox and enter the one-time code here.')
            }
          } else if (view === 'confirm') {
            const { error } = await accountClient.auth.verifyOtp({ email: normalizeEmail(email), token: code.trim(), type: 'email' })
            if (error) throw error
          } else {
            const { error } = await accountClient.auth.signInWithPassword({ email: email.trim(), password })
            if (error) throw error
          }
        } catch (e) {
          setIssue(e instanceof Error ? e.message : 'Could not reach the sign-in service.')
        } finally { setBusy(false) }
      }}>
      {view === 'signup' && <label>Display name<input value={name} minLength={2} maxLength={40} required
        autoComplete="nickname" onChange={e=>setName(e.target.value)} /></label>}
      <label>{view === 'signup' ? 'AIUB student email' : 'Email'}<input type="email"
        placeholder={view === 'signup' ? '25-12345-1@student.aiub.edu' : undefined} autoCapitalize="none" spellCheck={false} value={email} required autoComplete="email" onChange={e=>setEmail(e.target.value)} /></label>
      {(view === 'signin' || view === 'signup') && <label>Password<input type="password" value={password} required minLength={view === 'signup' ? 8 : undefined}
        autoComplete={view === 'signup' ? 'new-password' : 'current-password'} onChange={e=>setPassword(e.target.value)} /></label>}
      {view === 'confirm' && <label>Sign-up code<input inputMode="numeric" autoComplete="one-time-code" required
        pattern="[0-9]{6,10}" maxLength={10} value={code} onChange={e=>setCode(e.target.value)} /></label>}
      {issue && <p className="notice" role="alert">{issue}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}
      <button className="action" disabled={busy}>{busy ? 'Working…' : view === 'forgot' ? 'Send reset link' : titles[view]}</button>
      <div className="chips">
        {view !== 'signin' && <button type="button" onClick={()=>show('signin')}>Back to sign in</button>}
        {view === 'signin' && <button type="button" onClick={()=>show('signup')}>Create an account</button>}
        {view === 'signin' && <button type="button" onClick={()=>show('forgot')}>Forgot password?</button>}
        {view === 'signin' && <button type="button" onClick={()=>show('confirm')}>Confirm an email</button>}
        {view === 'confirm' && <button type="button" disabled={busy || !email.trim()} onClick={async () => {
          if (!accountClient || busy) return
          setBusy(true); setIssue(''); setNotice('')
          try {
            const { error } = await accountClient.auth.resend({ type: 'signup', email: normalizeEmail(email) })
            if (error) throw error
            setNotice('If confirmation is pending, a new code was sent.')
          } catch (e) { setIssue(e instanceof Error ? e.message : 'Could not resend the code.') }
          finally { setBusy(false) }
        }}>Resend code</button>}
      </div>
    </form>}
    {view === 'signin' && <p className="auth-divider" aria-hidden="true"><span>or</span></p>}
    <button className="auth-demo full" onClick={demo}><span aria-hidden="true">✦</span> Try Demo</button>
    <button className="secondary full account-back" onClick={practice}>Practice sign-up</button>
    </div>
  </div>
}

export function Recovery({ active, done }: { active: boolean; done: () => void }) {
  const [password,setPassword] = useState('')
  const [issue,setIssue] = useState('')
  const [busy,setBusy] = useState(false)
  return <>
    <h1>Set a new password</h1>
    {!active ? <p className="notice">This reset link has expired or was opened in a different browser. Request a new link.</p> : <form
      onSubmit={async e => {
        e.preventDefault()
        if (!accountClient || busy) return
        setBusy(true)
        setIssue('')
        try {
          const { error } = await accountClient.auth.updateUser({ password })
          if (error) throw error
          done()
        } catch (e) {
          setIssue(e instanceof Error ? e.message : 'Could not update your password.')
        } finally { setBusy(false) }
      }}>
      <label>New password<input type="password" value={password} required minLength={8}
        autoComplete="new-password" onChange={e=>setPassword(e.target.value)} /></label>
      <button className="action" disabled={busy}>Save password</button>
      {issue && <p className="notice" role="alert">{issue}</p>}
    </form>}
    <button className="secondary account-back" onClick={done}>Back to LoopSwap</button>
  </>
}
