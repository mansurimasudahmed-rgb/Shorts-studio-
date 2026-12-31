import { useEffect, useState } from 'react'
import { Button, Confirm, Dialog, PageHead, SelectField, TextField, useAction } from '../components/ui'
import { useClientMap } from '../components/forms'
import { Plain } from '../data/errors'
import { isExample, setExamples, signOut, toast, updateProfile, useApp } from '../data/store'
import { callFunction, supabase } from '../data/supabase'
import { download } from '../lib/csv'
import { formatDate, dateZA } from '../lib/dates'
import { formatMoney, formatPercent } from '../lib/money'
import { taxThreshold } from '../tax/engine'
import { RATES, SARS_CHECKED } from '../tax/rates'
import type { Bracket } from '../tax/types'
import type { Settings } from '../domain/types'

export function SettingsPage() {
  const { profile, guest } = useApp()
  if (!profile) return null
  return (
    <>
      <PageHead title="Settings"><Button icon="out" onClick={() => signOut()}>{guest ? 'Leave the example' : 'Sign out'}</Button></PageHead>
      <div className="split">
        <div className="stack"><ProfileCard />{!guest && <PasswordCard />}<DataCard /></div>
        <div className="stack"><NumbersCard />{profile.isOwner && !guest && <TeamCard />}<RatesCard /></div>
      </div>
    </>
  )
}

function ProfileCard() {
  const profile = useApp((s) => s.profile)!
  const [f, setF] = useState({ fullName: profile.fullName, role: profile.role, firm: profile.firm })
  const [busy, run] = useAction()
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }))
  return (
    <form className="card stack" noValidate onSubmit={(e) => { e.preventDefault(); run(async () => { if (!f.fullName.trim()) throw new Plain('Enter your name.'); await updateProfile({ fullName: f.fullName.trim(), role: f.role.trim(), firm: f.firm.trim() }) }, 'Saved') }}>
      <h2>You</h2>
      <TextField label="Name" value={f.fullName} onChange={set('fullName')} maxLength={120} autoComplete="name" />
      <TextField label="Job title" value={f.role} onChange={set('role')} maxLength={120} />
      <TextField label="Practice name" value={f.firm} onChange={set('firm')} maxLength={160} hint="Shown at the end of messages to clients." />
      {profile.email && <p className="muted small">Signed in as {profile.email}</p>}
      <div><Button look="primary" type="submit" busy={busy}>Save</Button></div>
    </form>
  )
}

function PasswordCard() {
  const email = useApp((s) => s.profile!.email)
  const [now, setNow] = useState('')
  const [next, setNext] = useState('')
  const [busy, run] = useAction()
  const submit = () => run(async () => {
    if (next.length < 10) throw new Plain('Use a new password of at least 10 characters.')
    const check = await supabase.auth.signInWithPassword({ email, password: now })
    if (check.error) throw new Plain('Your current password is not right.')
    const { error } = await supabase.auth.updateUser({ password: next, current_password: now })
    if (error) throw new Plain(error.code === 'same_password' ? 'Choose a password that is different from the old one.' : 'The password could not be changed. Try a stronger one.')
    setNow(''); setNext('')
  }, 'Password changed')
  return (
    <form className="card stack" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
      <h2>Password</h2>
      <input type="hidden" autoComplete="username" value={email} readOnly />
      <TextField label="Current password" type="password" value={now} onChange={setNow} autoComplete="current-password" maxLength={72} />
      <TextField label="New password" type="password" value={next} onChange={setNext} autoComplete="new-password" maxLength={72} hint="At least 10 characters." />
      <div><Button type="submit" busy={busy} disabled={!now || !next}>Change password</Button></div>
    </form>
  )
}

function NumbersCard() {
  const s = useApp((x) => x.profile!.settings)
  const [f, setF] = useState(() => ({ minutesPerReceipt: String(s.minutesPerReceipt), minutesPerCategory: String(s.minutesPerCategory), minutesPerReminder: String(s.minutesPerReminder), aiThreshold: String(s.aiThreshold) }))
  const [busy, run] = useAction()
  const bad = (v: string) => (!/^\d+(\.\d+)?$/.test(v.trim()) || Number(v) > 120 ? 'Use a number from 0 to 120.' : null)
  const field = (k: keyof Settings & `minutes${string}`, label: string) => <TextField label={label} value={f[k]} onChange={(v) => setF((x) => ({ ...x, [k]: v }))} inputMode="numeric" maxLength={5} error={bad(f[k])} />
  const wrong = [f.minutesPerReceipt, f.minutesPerCategory, f.minutesPerReminder].some((v) => bad(v))
  return (
    <form className="card stack" noValidate onSubmit={(e) => { e.preventDefault(); if (!wrong) run(() => updateProfile({ settings: { minutesPerReceipt: Number(f.minutesPerReceipt), minutesPerCategory: Number(f.minutesPerCategory), minutesPerReminder: Number(f.minutesPerReminder), aiThreshold: Number(f.aiThreshold) } }), 'Saved') }}>
      <div><h2>Hours saved and AI</h2><p className="sub">Hours saved is an estimate: these minutes times the work done.</p></div>
      <div className="grid-2">{field('minutesPerReceipt', 'Minutes per receipt')}{field('minutesPerCategory', 'Minutes per category')}{field('minutesPerReminder', 'Minutes per reminder')}
        <SelectField label="Save AI answers when" value={f.aiThreshold} onChange={(v) => setF((x) => ({ ...x, aiThreshold: v }))} options={['70', '80', '90', '95'].map((v) => [v, `${v}% sure or more`] as const)} hint="Below this, it asks you." /></div>
      <div><Button type="submit" busy={busy} disabled={wrong}>Save</Button></div>
    </form>
  )
}

function DataCard() {
  const { data, today, guest } = useApp()
  const example = useApp(isExample)
  const [busy, run] = useAction()
  const names = useClientMap()
  return (
    <section className="card stack">
      <h2>Your records</h2>
      <div className="row wrap">
        <Button icon="download" onClick={() => download(`books-backup-${today}.json`, new Blob([JSON.stringify({ savedOn: today, amountsAreIn: 'cents', ...data }, null, 1)], { type: 'application/json' }))}>Download a backup</Button>
        {!guest && <Button busy={busy} onClick={() => run(() => setExamples(!example), example ? 'Your own books are open' : 'Example clients are open')}>{example ? 'Open my own books' : 'Look at the example clients'}</Button>}
      </div>
      <p className="muted small">{names.size} clients, {data.txs.length} transactions, {data.docs.length} documents and {data.returns.length} returns. The backup holds the records, not the photos.</p>
    </section>
  )
}

interface Team { people: { id: string; fullName: string; firm: string; isOwner: boolean; email: string }[]; codes: { id: string; kind: string; label: string; expiresAt: string }[] }

function TeamCard() {
  const [team, setTeam] = useState<Team | null>(null)
  const [problem, setProblem] = useState(false)
  const [label, setLabel] = useState('')
  const [code, setCode] = useState<{ code: string; title: string; expiresAt: string } | null>(null)
  const [cancel, setCancel] = useState<string | null>(null)
  const [busy, run] = useAction()
  const load = () => callFunction<Team>('access', { action: 'team' }).then((t) => { setTeam(t); setProblem(false) }, () => setProblem(true))
  useEffect(() => { load() }, [])
  const make = (kind: 'invite' | 'reset', who: { id?: string; name: string }) => run(async () => {
    const r = await callFunction<{ code: string; expiresAt: string }>('access', { action: 'create_code', kind, userId: who.id, label: who.name })
    setCode({ ...r, title: kind === 'invite' ? 'Invite code' : `Reset code for ${who.name}` })
    setLabel('')
    load()
  })
  const day = (at: string) => formatDate(dateZA(new Date(at)))
  return (
    <section className="card stack">
      <div><h2>Accountants</h2><p className="sub">Each person has private books. You cannot see theirs.</p></div>
      {problem && <p className="note warn">The list could not be loaded. <button type="button" className="link" onClick={load}>Try again</button></p>}
      {team && <ul className="people">{team.people.map((p) => <li key={p.id}><div><span className="grow"><b>{p.fullName}</b><small>{p.email}{p.isOwner && ', owner'}</small></span><Button look="quiet" disabled={busy} onClick={() => make('reset', { id: p.id, name: p.fullName })}>Reset password</Button></div></li>)}
        {team.codes.map((c) => <li key={c.id}><div><span className="grow"><b>{c.label || 'Unused code'}</b><small>{c.kind === 'reset' ? 'Reset' : 'Invite'} code, works until {day(c.expiresAt)}</small></span><Button look="quiet" onClick={() => setCancel(c.id)}>Cancel</Button></div></li>)}</ul>}
      <form className="row wrap" style={{ alignItems: 'end' }} onSubmit={(e) => { e.preventDefault(); make('invite', { name: label.trim() }) }}><div className="grow"><TextField label="Who is it for?" value={label} onChange={setLabel} maxLength={200} placeholder="Name" /></div><Button type="submit" look="primary" busy={busy}>Make invite code</Button></form>
      {code && <Dialog title={code.title} onClose={() => setCode(null)} footer={<><Button onClick={() => navigator.clipboard.writeText(code.code).then(() => toast('Code copied'), () => toast('Select the code and copy it.', true))}>Copy</Button><Button look="primary" onClick={() => setCode(null)}>Done</Button></>}><div className="stack"><p className="code">{code.code}</p><p>It works once, until {day(code.expiresAt)}. It is not shown again, so send it now.</p></div></Dialog>}
      {cancel && <Confirm title="Cancel this code?" text="Nobody will be able to use it." action="Cancel the code" onClose={() => setCancel(null)} onYes={async () => { await callFunction('access', { action: 'cancel_code', id: cancel }); load() }} />}
    </section>
  )
}

function RatesCard() {
  const [year, setYear] = useState(String(RATES[0]!.year))
  const r = RATES.find((x) => String(x.year) === year)!
  const rand = (c: number) => formatMoney(c, { whole: true })
  const table = (title: string, rows: Bracket[]) => (
    <details><summary><b>{title}</b></summary><table className="steps"><tbody>{rows.map((b, i) => <tr key={b.above}><td>{i === 0 ? 'From R0' : `Above ${rand(b.above)}`}{rows[i + 1] && ` to ${rand(rows[i + 1]!.above)}`}</td><td>{b.base ? `${rand(b.base)} + ` : ''}{formatPercent(b.rate)}</td></tr>)}</tbody></table></details>
  )
  const facts: [string, string][] = [
    ['Tax-free income, under 65', rand(taxThreshold(r.personal, 'under65'))], ['Rebates', `${rand(r.personal.rebates.primary)}, ${rand(r.personal.rebates.secondary)}, ${rand(r.personal.rebates.tertiary)}`],
    ['Medical credit a month', `${rand(r.personal.medical.main)}, ${rand(r.personal.medical.first)}, then ${rand(r.personal.medical.extra)} each`], ['Company tax', formatPercent(r.business.company)], ['Trust tax', formatPercent(r.business.trust)],
    ['VAT', formatPercent(r.vat.rate)], ['Must register for VAT above', rand(r.vat.compulsory)], ['UIF', `${formatPercent(r.payroll.uif)} each, on pay up to ${rand(r.payroll.uifMonthlyCeiling)} a month`],
  ]
  return (
    <section className="card stack">
      <div className="card-head" style={{ margin: 0 }}><div><h2>Tax rates in use</h2><p className="sub">{SARS_CHECKED ? `Checked against SARS on ${formatDate(SARS_CHECKED)}` : 'Not checked yet'}</p></div><select className="pick" aria-label="Tax year" value={year} onChange={(e) => setYear(e.target.value)}>{RATES.map((x) => <option key={x.year}>{x.year}</option>)}</select></div>
      <dl className="facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      {table('Personal income tax', r.personal.brackets)}{table('Small business corporations', r.business.sbc)}{table('Turnover tax', r.business.turnover)}
    </section>
  )
}
