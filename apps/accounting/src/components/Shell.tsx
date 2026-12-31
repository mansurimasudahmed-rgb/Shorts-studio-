import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { BRAND } from '../brand'
import { attention, notices } from '../domain/dashboard'
import { isExample, setExamples, signOut, useApp } from '../data/store'
import { Button, Icon, initials, Logo, useAction, type IconName } from './ui'
import { matches } from '../lib/search'
import { useClients } from './forms'

const MAIN: [string, string, IconName][] = [['/', 'Dashboard', 'home'], ['/clients', 'Clients', 'users'], ['/bookkeeping', 'Bookkeeping', 'coins'], ['/returns', 'Tax returns', 'file']]
const AI: [string, string][] = [['/receipts', 'AI Receipt Reader'], ['/categorizer', 'AI Categorizer'], ['/reminders', 'AI Doc Reminders']]

function Side({ onGo }: { onGo?: () => void }) {
  const [path] = useLocation()
  const { data, today, profile } = useApp()
  const due = useMemo(() => attention(data, today).length, [data, today])
  const item = (to: string, label: string, icon: IconName, extra?: ReactNode, cls?: string) => {
    const on = to === '/' ? path === '/' : path === to || path.startsWith(`${to}/`)
    return <Link key={to} href={to} className={cls} aria-current={on ? 'page' : undefined} onClick={onGo}><Icon of={icon} size={18} /><span>{label}</span>{extra}</Link>
  }
  return (
    <div className="side">
      <Link href="/" className="logo" onClick={onGo}><Logo /></Link>
      <nav className="nav" aria-label="Main">
        {MAIN.map(([to, label, icon]) => item(to, label, icon, to === '/returns' && due > 0 ? <span className="badge" aria-label={`${due} due soon or late`}>{due}</span> : undefined))}
        <p className="nav-head">AI tools</p>
        {AI.map(([to, label]) => item(to, label, 'wand', undefined, 'ai'))}
        <hr />
        {item('/settings', 'Settings', 'gear')}
      </nav>
      {profile && <Link href="/settings" className="me" onClick={onGo}><span className="avatar a0" aria-hidden="true">{initials(profile.fullName)}</span><span><b>{profile.fullName}</b><small>{profile.role}</small></span></Link>}
    </div>
  )
}

export function Shell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  const [path] = useLocation()
  const main = useRef<HTMLElement>(null)
  useEffect(() => { window.scrollTo(0, 0) }, [path])
  return (
    <div className="frame">
      <div className="topbar">
        <button type="button" className="icon-btn bare" onClick={() => setOpen(true)} aria-label="Open menu"><Icon of="menu" size={20} /></button>
        <Link href="/" className="logo"><Logo /></Link>
      </div>
      <Side />
      {open && <Drawer onClose={() => setOpen(false)} />}
      <main className="main" ref={main}><ExampleBanner />{children}</main>
    </div>
  )
}

function Drawer({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close() }, [])
  return <dialog ref={ref} className="drawer" aria-label="Menu" onCancel={(e) => { e.preventDefault(); onClose() }} onClick={(e) => { if (e.target === ref.current) onClose() }}><Side onGo={onClose} /></dialog>
}

function ExampleBanner() {
  const example = useApp(isExample)
  const guest = useApp((s) => s.guest)
  const [busy, run] = useAction()
  if (!example) return null
  return (
    <div className="banner">
      <p><b>These are example clients.</b> Try anything you like. Nothing you change here is kept.</p>
      {guest ? <Button onClick={() => signOut()}>Sign in or join</Button> : <Button busy={busy} onClick={() => run(() => setExamples(false), 'Your own books are open. Start by adding a client.')}>Start with my own clients</Button>}
    </div>
  )
}

/** Closes a popover on Escape or a tap elsewhere. */
function useAway(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const tap = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close() }
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    document.addEventListener('pointerdown', tap)
    document.addEventListener('keydown', key)
    return () => { document.removeEventListener('pointerdown', tap); document.removeEventListener('keydown', key) }
  })
  return ref
}

export function ClientSearch() {
  const clients = useClients(true)
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const [, go] = useLocation()
  const ref = useAway(!!text, () => setText(''))
  const q = text.trim().toLowerCase()
  const hits = q ? clients.filter((c) => matches(q, c.name, c.contact, c.email, c.taxNumber, c.vatNumber)).slice(0, 8) : []
  const pick = (id: string) => { setText(''); go(`/clients/${id}`) }
  return (
    <div className="search" ref={ref}>
      <Icon of="search" size={16} />
      <input type="search" role="combobox" aria-expanded={!!q} aria-controls="client-hits" aria-autocomplete="list" aria-activedescendant={hits[at] ? `hit-${at}` : undefined} aria-label="Search clients" placeholder="Search clients" autoComplete="off" value={text}
        onChange={(e) => { setText(e.target.value); setAt(0) }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') { e.preventDefault(); setAt((i) => Math.min(i + 1, hits.length - 1)) }
          if (e.key === 'ArrowUp') { e.preventDefault(); setAt((i) => Math.max(i - 1, 0)) }
          if (e.key === 'Enter' && hits[at]) pick(hits[at].id)
        }} />
      {q && (
        <div className="pop" id="client-hits" role="listbox" aria-label="Clients">
          {hits.map((c, i) => <button type="button" key={c.id} id={`hit-${i}`} role="option" aria-selected={i === at} data-active={i === at} tabIndex={-1} onClick={() => pick(c.id)}>{c.name}<small>{c.archived ? 'Archived' : c.contact || c.email}</small></button>)}
          {!hits.length && <p className="muted">No client matches "{text.trim()}".</p>}
        </div>
      )}
    </div>
  )
}

const SEEN = `${BRAND}-seen`
const readSeen = (): string[] => { try { const v: unknown = JSON.parse(localStorage.getItem(SEEN) ?? '[]'); return Array.isArray(v) ? v.map(String) : [] } catch { return [] } }

export function Bell() {
  const { data, today } = useApp()
  const list = useMemo(() => notices(data, today), [data, today])
  const [open, setOpen] = useState(false)
  const [seen, setSeen] = useState(readSeen)
  const ref = useAway(open, () => setOpen(false))
  const fresh = list.some((n) => !seen.includes(n.id))
  const toggle = () => {
    setOpen(!open)
    const ids = list.map((n) => n.id)
    setSeen(ids)
    try { localStorage.setItem(SEEN, JSON.stringify(ids)) } catch { /* Private mode: the dot simply comes back. */ }
  }
  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <button type="button" className="icon-btn" onClick={toggle} aria-expanded={open} aria-label={fresh ? 'Notifications, some are new' : 'Notifications'}><Icon of="bell" size={17} />{fresh && <span className="dot" />}</button>
      {open && (
        <div className="pop">
          {list.map((n) => <Link key={n.id} href={n.to} className={n.level === 'late' ? 'late' : undefined}>{n.text}<small>{n.detail}</small></Link>)}
          {!list.length && <p className="muted">Nothing needs you right now.</p>}
        </div>
      )}
    </div>
  )
}
