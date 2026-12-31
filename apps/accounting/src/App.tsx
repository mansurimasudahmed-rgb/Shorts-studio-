import { Component, useEffect, useRef, type ReactNode } from 'react'
import { Redirect, Route, Switch } from 'wouter'
import { Shell } from './components/Shell'
import { Button, Icon, Logo } from './components/ui'
import { dismissToast, openAccount, refresh, signOut, useApp } from './data/store'
import { supabase } from './data/supabase'
import { Bookkeeping } from './pages/Bookkeeping'
import { Categorizer } from './pages/Categorizer'
import { ClientPage } from './pages/ClientPage'
import { Clients } from './pages/Clients'
import { Dashboard } from './pages/Dashboard'
import { Receipts } from './pages/Receipts'
import { Reminders } from './pages/Reminders'
import { Returns } from './pages/Returns'
import { SettingsPage } from './pages/SettingsPage'
import { SignIn } from './pages/SignIn'

export function App() {
  const phase = useApp((s) => s.phase)
  return <Guard><Screen phase={phase} /><Toasts /></Guard>
}

function Screen({ phase }: { phase: string }) {
  useFreshData()
  if (phase === 'signedOut') return <SignIn />
  if (phase === 'failed') return <Failed />
  if (phase !== 'ready') return <main className="door" aria-busy="true"><div className="spinner" role="status" aria-label="Loading" /></main>
  return (
    <Shell>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/clients" component={Clients} />
        <Route path="/clients/:id">{({ id }) => <ClientPage key={id} id={id} />}</Route>
        <Route path="/bookkeeping" component={Bookkeeping} />
        <Route path="/returns" component={Returns} />
        <Route path="/receipts" component={Receipts} />
        <Route path="/categorizer" component={Categorizer} />
        <Route path="/reminders" component={Reminders} />
        <Route path="/settings" component={SettingsPage} />
        <Route><Redirect to="/" replace /></Route>
      </Switch>
    </Shell>
  )
}

/** Loads changes from other devices when someone comes back to the tab. Never while a form is open. */
function useFreshData() {
  useEffect(() => {
    const check = () => {
      const old = Date.now() - useApp.getState().loadedAt > 60_000
      if (document.visibilityState === 'visible' && old && !document.querySelector('dialog[open]')) refresh().catch(() => undefined)
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [])
}

function Failed() {
  const problem = useApp((s) => s.problem)
  const again = async () => {
    const { data } = await supabase.auth.getSession()
    if (data.session) openAccount(data.session.user.id, data.session.user.email ?? '')
    else signOut()
  }
  return <main className="door"><span className="logo"><Logo /></span><div className="card stack"><h2>Your books could not be loaded</h2><p>{problem}</p><Button look="primary" onClick={again}>Try again</Button><Button onClick={() => signOut()}>Sign out</Button></div></main>
}

function Toasts() {
  const toasts = useApp((s) => s.toasts)
  const box = useRef<HTMLDivElement>(null)
  // Shown again for each message so it sits above any open dialog.
  useEffect(() => {
    const el = box.current
    if (!el?.showPopover) return
    if (el.matches(':popover-open')) el.hidePopover()
    if (toasts.length) el.showPopover()
  }, [toasts])
  return (
    <div className="toasts" popover="manual" ref={box} role="status" aria-live="polite">
      {toasts.map((t) => <div key={t.id} className={t.bad ? 'toast bad' : 'toast'}><span>{t.text}</span><button type="button" onClick={() => dismissToast(t.id)} aria-label="Dismiss"><Icon of="close" size={14} /></button></div>)}
    </div>
  )
}

class Guard extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false }
  static getDerivedStateFromError() { return { broken: true } }
  override render() {
    if (!this.state.broken) return this.props.children
    return <main className="door"><div className="card stack"><h2>Something went wrong on this screen</h2><p>Your saved records are safe. Reload to carry on.</p><Button look="primary" onClick={() => { location.href = '/' }}>Reload</Button></div></main>
  }
}
