import { useState } from 'react'
import { Button, Logo, TextField, useAction } from '../components/ui'
import { Plain } from '../data/errors'
import { openAccount, openGuest, useApp } from '../data/store'
import { callFunction, supabase } from '../data/supabase'

type Mode = 'in' | 'join' | 'reset'

export function SignIn() {
  const problem = useApp((s) => s.problem)
  const [mode, setMode] = useState<Mode>('in')
  const [f, setF] = useState({ email: '', password: '', fullName: '', firm: '', role: '', code: '' })
  const [busy, run] = useAction()
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }))

  const signIn = async (email: string) => {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password: f.password })
    if (error) {
      if (error.code === 'invalid_credentials') throw new Plain('That email and password do not match. Try again, or ask for a reset code.')
      if (error.status === 429) throw new Plain('Too many tries. Wait a few minutes and try again.')
      throw error
    }
    await openAccount(data.user.id, data.user.email ?? email)
  }
  const submit = () => run(async () => {
    const email = f.email.trim().toLowerCase()
    if (mode !== 'reset' && !email) throw new Plain('Enter your email address.')
    if (!f.password) throw new Plain('Enter a password.')
    if (mode === 'in') return signIn(email)
    if (f.password.length < 10) throw new Plain('Use a password of at least 10 characters.')
    if (!f.code.trim()) throw new Plain('Enter the code you were given.')
    if (mode === 'join') {
      if (!f.fullName.trim()) throw new Plain('Enter your name.')
      await callFunction('access', { action: 'join', email, password: f.password, fullName: f.fullName, firm: f.firm, role: f.role, code: f.code })
      return signIn(email)
    }
    await callFunction('access', { action: 'reset', password: f.password, code: f.code })
    setF((x) => ({ ...x, code: '', password: '' }))
    setMode('in')
  }, mode === 'reset' ? 'Password changed. Sign in with the new one.' : undefined)

  const title = { in: 'Sign in', join: 'Join with an invite code', reset: 'Set a new password' }[mode]
  return (
    <main className="door">
      <span className="logo"><Logo /></span>
      <form className="card stack" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
        <h1 style={{ fontSize: 24 }}>{title}</h1>
        {problem && mode === 'in' && <p className="note warn">{problem}</p>}
        {mode !== 'in' && <TextField label={mode === 'join' ? 'Invite code' : 'Reset code'} value={f.code} onChange={set('code')} maxLength={40} hint={mode === 'reset' ? 'Ask the owner of this app for one.' : undefined} />}
        {mode === 'join' && <><TextField label="Your name" value={f.fullName} onChange={set('fullName')} autoComplete="name" maxLength={120} /><TextField label="Your job title" value={f.role} onChange={set('role')} placeholder="Accountant" maxLength={120} /><TextField label="Practice name" value={f.firm} onChange={set('firm')} autoComplete="organization" maxLength={160} hint="Shown at the end of messages to clients." /></>}
        {mode !== 'reset' && <TextField label="Email" type="email" inputMode="email" value={f.email} onChange={set('email')} autoComplete="username" maxLength={254} />}
        <TextField label={mode === 'in' ? 'Password' : 'New password'} type="password" value={f.password} onChange={set('password')} autoComplete={mode === 'in' ? 'current-password' : 'new-password'} maxLength={72} hint={mode === 'in' ? undefined : 'At least 10 characters.'} />
        <Button look="primary" type="submit" busy={busy}>{mode === 'in' ? 'Sign in' : mode === 'join' ? 'Create my login' : 'Save password'}</Button>
        <div className="row wrap between">
          {mode === 'in' ? <><button type="button" className="link small" onClick={() => setMode('join')}>I have an invite code</button><button type="button" className="link small" onClick={() => setMode('reset')}>Forgot password</button></> : <button type="button" className="link small" onClick={() => setMode('in')}>Back to sign in</button>}
        </div>
      </form>
      <Button look="quiet" onClick={openGuest}>Look around with example clients</Button>
    </main>
  )
}
