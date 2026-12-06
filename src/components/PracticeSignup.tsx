import { useState } from 'react'
import { isStudentEmail, normalizeEmail } from '../lib/studentEmail'

export const practiceCode = '246810'
const titles = { signup: 'Create an account', confirm: 'Confirm your email', profile: 'Set up your profile' } as const

export function PracticeSignup({ enterDemo, back }: { enterDemo: () => void; back: () => void }) {
  const [step,setStep] = useState<keyof typeof titles>('signup')
  const [name,setName] = useState('')
  const [email,setEmail] = useState('')
  const [code,setCode] = useState('')
  const [issue,setIssue] = useState('')
  return <>
    <p className="eyebrow">Practice sign-up</p>
    <h1>{titles[step]}</h1>
    <p className="notice" role="note">This walkthrough for judges shows the AIUB sign-up flow. It creates no account and sends no email.</p>
    <form onSubmit={e => {
      e.preventDefault()
      setIssue('')
      if (step === 'signup') {
        if (isStudentEmail(email)) setStep('confirm')
        else setIssue('Use your @student.aiub.edu Outlook email to create an account.')
      } else if (step === 'confirm') {
        if (code.trim() === practiceCode) setStep('profile')
        else setIssue('That code is incorrect. Enter the practice code shown above.')
      } else enterDemo()
    }}>
      {step === 'signup' && <>
        <label>Display name<input value={name} minLength={2} maxLength={40} required autoComplete="off"
          onChange={e => setName(e.target.value)} /></label>
        <label>AIUB student email<input type="email" placeholder="25-12345-1@student.aiub.edu" autoCapitalize="none"
          spellCheck={false} autoComplete="off" value={email} required onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" required minLength={8} autoComplete="off" /></label>
      </>}
      {step === 'confirm' && <>
        <p className="notice" role="status">A real account receives this code in its student Outlook inbox.
          Practice code for {normalizeEmail(email)}: <strong>{practiceCode}</strong></p>
        <label>Sign-up code<input inputMode="numeric" autoComplete="off" required pattern="[0-9]{6,10}" maxLength={10}
          value={code} onChange={e => setCode(e.target.value)} /></label>
      </>}
      {step === 'profile' && <>
        <p className="meta" role="status">AIUB student email verified</p>
        <label>Display name<input value={name} readOnly /></label>
      </>}
      {issue && <p className="notice" role="alert">{issue}</p>}
      <button className="action">{step === 'profile' ? 'Join the skill exchange' : titles[step]}</button>
    </form>
    <button className="secondary full" onClick={back}>Back to sign in</button>
  </>
}
