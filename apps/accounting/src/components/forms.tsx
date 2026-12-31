import { useMemo, useState, type ReactNode } from 'react'
import { categoriesFor, categoryInfo } from '../domain/categories'
import { defaultVat, findDuplicate } from '../domain/books'
import { quickBooksRows } from '../domain/importBank'
import { emailLink, openDocs, standardMessage, whatsappLink } from '../domain/reminders'
import { periodStyle, STATUS_ORDER, usualDueDate, withStatus } from '../domain/returns'
import { kindLabels, returnLabels, statusLabels, type Client, type ClientKind, type Doc, type ReturnStatus, type ReturnType, type TaxReturn, type Tx } from '../domain/types'
import { aiReady, writeReminder } from '../data/ai'
import { openFile, remove, save, toast, uploadFile, useApp } from '../data/store'
import { addDays, addMonths, daysBetween, formatDate, isDate, monthOf, monthShort } from '../lib/dates'
import { download, toCsv } from '../lib/csv'
import { FILE_TYPES, prepareFile } from '../lib/image'
import { formatMoney, moneyInput, parseMoney } from '../lib/money'
import { vatInside, type VatTreatment } from '../tax/engine'
import { VAT_RATE } from '../tax/rates'
import type { AgeGroup } from '../tax/types'
import { Button, Check, Confirm, Dialog, Icon, MoneyField, SelectField, TextField, useAction, type Option } from './ui'

export const newId = () => crypto.randomUUID()
export const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
export const kindOptions = Object.entries(kindLabels) as Option[]
export const ageOptions: readonly (readonly [AgeGroup, string])[] = [['under65', 'Under 65'], ['65to74', '65 to 74'], ['75plus', '75 or older']]

export function useClients(all = false): Client[] {
  const clients = useApp((s) => s.data.clients)
  return useMemo(() => clients.filter((c) => all || !c.archived).sort((a, b) => a.name.localeCompare(b.name)), [clients, all])
}
export const useClientMap = () => {
  const clients = useApp((s) => s.data.clients)
  return useMemo(() => new Map(clients.map((c) => [c.id, c])), [clients])
}
export function ClientSelect({ value, onChange, blank = 'Choose a client', label = 'Client', error, filter, hint }: { value: string; onChange: (v: string) => void; blank?: string; label?: string; error?: string | null; filter?: (c: Client) => boolean; hint?: string }) {
  const clients = useClients()
  const map = useClientMap()
  const list = filter ? clients.filter(filter) : clients
  // Keeps an archived client visible when editing one of their old records.
  const current = value && !list.some((c) => c.id === value) ? map.get(value) : undefined
  return <SelectField label={label} value={value} onChange={onChange} blank={blank} error={error} hint={hint} options={[...(current ? [current] : []), ...list].map((c) => [c.id, c.name] as const)} />
}

export function FilePick({ children, onFile, busy }: { children: ReactNode; onFile: (f: File) => void; busy?: boolean }) {
  return (
    <label className="btn" aria-disabled={busy}>
      <Icon of="clip" size={15} />{busy ? 'One moment…' : children}
      <input className="sr" type="file" accept={FILE_TYPES} disabled={busy} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f) }} />
    </label>
  )
}

// ---------------------------------------------------------------- Client

export function ClientForm({ client, onClose, onSaved }: { client?: Client; onClose: () => void; onSaved?: (c: Client) => void }) {
  const [c, setC] = useState<Client>(() => client ?? {
    id: newId(), name: '', kind: 'company', contact: '', email: '', phone: '', taxNumber: '', vatNumber: '', vatRegistered: false, yearEnd: 2, age: 'under65', notes: '', archived: false, createdAt: new Date().toISOString(),
  })
  const [tried, setTried] = useState(false)
  const [busy, run] = useAction()
  const others = useApp((s) => s.data.clients)
  const set = <K extends keyof Client>(k: K) => (v: Client[K]) => setC((x) => ({ ...x, [k]: v }))
  const person = c.kind === 'individual' || c.kind === 'sole_prop'
  const vat = c.vatNumber.replace(/\s/g, '')
  const errors = {
    name: !c.name.trim() ? 'Add a name.' : null,
    email: c.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.email.trim()) ? 'Check this email address.' : null,
    phone: c.phone && !whatsappLink(c.phone, '') ? 'Check this number. Example: 082 123 4567' : null,
    vatNumber: c.vatRegistered && vat && !/^4\d{9}$/.test(vat) ? 'A VAT number is 10 digits and starts with 4.' : null,
  }
  const twin = others.some((o) => o.id !== c.id && o.name.trim().toLowerCase() === c.name.trim().toLowerCase())
  const submit = async () => {
    setTried(true)
    if (Object.values(errors).some(Boolean)) return
    const ready = { ...c, name: c.name.trim(), contact: c.contact.trim(), email: c.email.trim(), phone: c.phone.trim(), vatNumber: c.vatRegistered ? vat : '' }
    if (await run(() => save('clients', [ready]), client ? 'Client updated' : 'Client added')) { onSaved?.(ready); onClose() }
  }
  const show = (e: string | null) => (tried ? e : null)
  return (
    <Dialog title={client ? 'Edit client' : 'Add client'} onClose={onClose} onSubmit={submit} footer={<><Button onClick={onClose}>Cancel</Button><Button look="primary" type="submit" busy={busy}>Save</Button></>}>
      <div className="grid-2">
        <TextField className="span-2" label="Name" value={c.name} onChange={set('name')} error={show(errors.name)} hint={twin ? 'You already have a client with this name.' : undefined} />
        <SelectField label="Type" value={c.kind} onChange={(v) => setC((x) => ({ ...x, kind: v as ClientKind, yearEnd: v === 'company' || v === 'sbc' ? x.yearEnd : 2 }))} options={kindOptions} />
        <SelectField label="Financial year ends in" value={String(c.yearEnd)} onChange={(v) => set('yearEnd')(Number(v))} options={MONTH_NAMES.map((m, i) => [String(i + 1), m] as const)} />
        {person && <SelectField className="span-2" label="Age at the end of the tax year" value={c.age} onChange={(v) => set('age')(v as AgeGroup)} options={ageOptions} />}
        <TextField label="Contact person" value={c.contact} onChange={set('contact')} />
        <TextField label="WhatsApp number" value={c.phone} onChange={set('phone')} type="tel" inputMode="tel" maxLength={40} error={show(errors.phone)} />
        <TextField className="span-2" label="Email" value={c.email} onChange={set('email')} type="email" inputMode="email" maxLength={254} error={show(errors.email)} />
        <TextField label="Income tax number" value={c.taxNumber} onChange={set('taxNumber')} maxLength={40} />
        <div className="field"><span className="label">VAT</span><Check label="Registered for VAT" checked={c.vatRegistered} onChange={set('vatRegistered')} /></div>
        {c.vatRegistered && <TextField className="span-2" label="VAT number" value={c.vatNumber} onChange={set('vatNumber')} inputMode="numeric" maxLength={20} error={show(errors.vatNumber)} />}
        <TextField className="span-2" label="Notes" value={c.notes} onChange={set('notes')} area maxLength={5000} />
      </div>
    </Dialog>
  )
}

// ---------------------------------------------------------------- Transaction

const treatments: readonly (readonly [VatTreatment, string])[] = [['standard', `Standard (${VAT_RATE / 100}%)`], ['zero', 'Zero-rated'], ['exempt', 'Exempt'], ['none', 'No VAT']]

export function TxForm({ tx, clientId = '', onClose }: { tx?: Tx; clientId?: string; onClose: () => void }) {
  const { today, data } = useApp()
  const clients = useClientMap()
  const [t, setT] = useState(() => ({
    id: tx?.id ?? newId(), clientId: tx?.clientId ?? clientId, type: tx?.type ?? ('expense' as Tx['type']), date: tx?.date ?? today, description: tx?.description ?? '',
    amount: tx ? moneyInput(tx.amount) : '', category: tx?.category ?? '', treatment: tx?.treatment ?? ('none' as VatTreatment), vat: tx ? moneyInput(tx.vat) : '', vatTyped: !!tx && tx.vat !== (tx.treatment === 'standard' ? vatInside(tx.amount, VAT_RATE) : 0),
  }))
  const [tried, setTried] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, run] = useAction()
  const client = clients.get(t.clientId)
  const amount = parseMoney(t.amount)

  const change = (patch: Partial<typeof t>) => setT((old) => {
    const next = { ...old, ...patch }
    const who = clients.get(next.clientId)
    // A new category or client brings its usual VAT. The person can still change it.
    if (patch.category !== undefined || patch.clientId !== undefined || patch.type !== undefined) {
      if (patch.type !== undefined && categoryInfo(next.category)?.type !== next.type) next.category = ''
      if (!next.vatTyped) next.treatment = defaultVat(who, next.category || null, 0, VAT_RATE).treatment
    }
    if (patch.treatment !== undefined) next.vatTyped = false
    if (!who?.vatRegistered) { next.treatment = 'none'; next.vatTyped = false }
    if (!next.vatTyped) { const a = parseMoney(next.amount); next.vat = next.treatment === 'standard' && a !== null ? moneyInput(vatInside(a, VAT_RATE)) : '0.00' }
    return next
  })
  const vat = t.vat.trim() ? parseMoney(t.vat) : 0
  const most = amount === null ? 0 : vatInside(amount, VAT_RATE)
  const errors = {
    clientId: t.clientId ? null : 'Choose a client.',
    date: isDate(t.date) ? null : 'Add a date.',
    description: t.description.trim() ? null : 'Say what it was for.',
    amount: amount === null ? 'Type an amount like 1250.00' : amount === 0 ? 'The amount cannot be zero.' : null,
    vat: t.treatment !== 'standard' ? null : vat === null ? 'Type an amount like 1250.00' : amount !== null && (Math.abs(vat) > Math.abs(most) + 2 || (vat !== 0 && Math.sign(vat) !== Math.sign(amount))) ? `VAT here cannot be more than ${formatMoney(most)}.` : null,
  }
  const show = (e: string | null) => (tried ? e : null)
  const twin = amount && t.clientId ? findDuplicate(data, { clientId: t.clientId, date: t.date, amount, type: t.type }, t.id) : undefined
  // A VAT return is kept by its last month and usually covers two.
  const filed = data.returns.some((r) => r.clientId === t.clientId && r.type === 'VAT201' && r.status === 'filed' && [r.period, monthOf(addMonths(`${r.period}-01`, -1))].includes(monthOf(t.date)))

  const submit = async () => {
    setTried(true)
    if (Object.values(errors).some(Boolean) || amount === null || vat === null) return
    const category = t.category || null
    const same = tx && tx.category === category
    const row: Tx = {
      id: t.id, clientId: t.clientId, date: t.date, description: t.description.trim(), type: t.type, amount, vat: t.treatment === 'standard' ? vat : 0, treatment: t.treatment,
      category, categorySource: same ? tx.categorySource : category ? 'manual' : null, confidence: same ? tx.confidence : null,
      source: tx?.source ?? 'manual', items: tx?.items ?? null, filePath: tx?.filePath ?? null, createdAt: tx?.createdAt ?? new Date().toISOString(),
    }
    if (await run(() => save('txs', [row]), 'Saved')) onClose()
  }
  return (
    <>
      <Dialog title={tx ? 'Edit transaction' : 'Add transaction'} onClose={onClose} onSubmit={submit} footer={<>
        {tx && <Button look="danger" className="left" onClick={() => setAsking(true)}>Delete</Button>}
        <Button onClick={onClose}>Cancel</Button><Button look="primary" type="submit" busy={busy}>Save</Button>
      </>}>
        <div className="grid-2">
          <SelectField label="Money" value={t.type} onChange={(v) => change({ type: v as Tx['type'] })} options={[['expense', 'Out (expense)'], ['income', 'In (income)']]} />
          <TextField label="Date" type="date" value={t.date} onChange={(v) => change({ date: v })} error={show(errors.date)} />
          <div className="span-2"><ClientSelect value={t.clientId} onChange={(v) => change({ clientId: v })} error={show(errors.clientId)} /></div>
          <TextField className="span-2" label="Description" value={t.description} onChange={(v) => change({ description: v })} maxLength={500} error={show(errors.description)} />
          <MoneyField label={client?.vatRegistered ? 'Amount including VAT' : 'Amount'} value={t.amount} onChange={(v) => change({ amount: v })} error={show(errors.amount)} hint="Use a minus for a refund." />
          <SelectField label="Category" value={t.category} onChange={(v) => change({ category: v })} blank="Not sorted yet" options={categoriesFor(t.type).map((c) => [c.name, c.name] as const)} />
          {client?.vatRegistered && <>
            <SelectField label="VAT type" value={t.treatment} onChange={(v) => change({ treatment: v as VatTreatment })} options={treatments} />
            {t.treatment === 'standard' && <MoneyField label="VAT in this amount" value={t.vat} onChange={(v) => change({ vat: v, vatTyped: true })} error={errors.vat} />}
          </>}
          {tx?.filePath && <div className="span-2"><Button icon="clip" onClick={() => openFile(tx.filePath!)}>Open the attached file</Button></div>}
          {twin && <p className="note warn span-2">There is already one for {formatMoney(twin.amount)} on this date: {twin.description}.</p>}
          {filed && <p className="note warn span-2">This date may fall in a VAT return you already filed.</p>}
        </div>
      </Dialog>
      {asking && tx && <Confirm title="Delete this transaction?" text={`${tx.description}, ${formatMoney(tx.amount)}. This cannot be undone.`} action="Delete" onClose={() => setAsking(false)} onYes={async () => { await remove('txs', [tx.id]); toast('Deleted'); onClose() }} />}
    </>
  )
}

// ---------------------------------------------------------------- Documents and reminders

const COMMON_DOCS = ['Bank statement', 'Supplier invoices', 'Sales invoices', 'Till slips', 'Payroll report', 'IRP5 certificate', 'Medical aid certificate', 'Retirement annuity certificate', 'Loan statement', 'Fuel log']

export function RequestDocs({ clientId = '', onClose }: { clientId?: string; onClose: () => void }) {
  const today = useApp((s) => s.today)
  const [client, setClient] = useState(clientId)
  const [picked, setPicked] = useState<string[]>([])
  const [other, setOther] = useState('')
  const [due, setDue] = useState(addDays(today, 7))
  const [tried, setTried] = useState(false)
  const [sent, setSent] = useState(false)
  // Fixed once, so pressing save again after a dropped connection cannot make copies.
  const [ids] = useState(() => new Map<string, string>())
  const [busy, run] = useAction()
  const titles = [...new Set([...picked, ...other.split(/[\n,;]/).map((s) => s.trim().slice(0, 200)).filter(Boolean)])]
  const submit = async () => {
    setTried(true)
    if (!client || !titles.length || !isDate(due)) return
    const docs = titles.map((title): Doc => {
      if (!ids.has(title)) ids.set(title, newId())
      return { id: ids.get(title)!, clientId: client, title, requestedOn: today, dueOn: due, receivedOn: null, filePath: null }
    })
    if (await run(() => save('docs', docs))) setSent(true)
  }
  if (sent) return <SendReminder clientIds={[client]} onClose={onClose} />
  return (
    <Dialog title="Request docs" onClose={onClose} onSubmit={submit} footer={<><Button onClick={onClose}>Cancel</Button><Button look="primary" type="submit" busy={busy}>Next: write the message</Button></>}>
      <div className="stack">
        <ClientSelect value={client} onChange={setClient} error={tried && !client ? 'Choose a client.' : null} />
        <fieldset className="field">
          <legend className="label small"><b>What do you need?</b></legend>
          <div className="grid-2" style={{ marginTop: 6 }}>{COMMON_DOCS.map((d) => <Check key={d} label={d} checked={picked.includes(d)} onChange={(on) => setPicked((p) => (on ? [...p, d] : p.filter((x) => x !== d)))} />)}</div>
        </fieldset>
        <TextField label="Anything else" value={other} onChange={setOther} hint="Put a comma between documents." error={tried && !titles.length ? 'Choose or type at least one document.' : null} maxLength={1000} />
        <TextField label="Needed by" type="date" value={due} onChange={setDue} error={tried && !isDate(due) ? 'Add a date.' : null} />
      </div>
    </Dialog>
  )
}

export function SendReminder({ clientIds, onClose }: { clientIds: string[]; onClose: () => void }) {
  const [queue] = useState(clientIds)
  const [at, setAt] = useState(0)
  const { data, profile, today } = useApp()
  const client = data.clients.find((c) => c.id === queue[at])
  const docs = client ? openDocs(data, client.id) : []
  const next = () => (at + 1 < queue.length ? setAt(at + 1) : onClose())
  if (!client || !profile) return null
  const due = docs.reduce<string | null>((m, d) => (d.dueOn && (!m || d.dueOn < m) ? d.dueOn : m), null)
  const sender = [profile.fullName, profile.firm].filter(Boolean).join(', ')
  return <ReminderBox key={client.id} client={client} titles={docs.map((d) => d.title)} due={due} sender={sender} today={today} place={queue.length > 1 ? `${at + 1} of ${queue.length}` : ''} last={at + 1 >= queue.length} onNext={next} onClose={onClose} times={data.reminders.filter((r) => r.clientId === client.id).length} />
}

function ReminderBox({ client, titles, due, sender, today, place, last, times, onNext, onClose }: { client: Client; titles: string[]; due: string | null; sender: string; today: string; place: string; last: boolean; times: number; onNext: () => void; onClose: () => void }) {
  const [text, setText] = useState(() => standardMessage(client, titles, due, sender, today))
  const [logged, setLogged] = useState(false)
  const [writing, write] = useAction()
  const wa = whatsappLink(client.phone, text)
  const mail = emailLink(client.email, `Documents needed for ${client.name}`, text)
  const log = (channel: 'whatsapp' | 'email' | 'copy') => {
    if (logged) return
    setLogged(true)
    save('reminders', [{ id: newId(), clientId: client.id, channel, message: text.slice(0, 4000), sentAt: new Date().toISOString() }]).catch(() => { setLogged(false); toast('The reminder opened, but it could not be noted here.', true) })
  }
  const withAi = () => write(async () => {
    if (!(await aiReady())) return toast('AI is not switched on, so this is the standard message.')
    setText(await writeReminder({ client: client.name, contact: client.contact, titles, due: due ? formatDate(due) : '', daysLate: due ? Math.max(0, daysBetween(due, today)) : 0, timesReminded: Math.min(1000, times), sender }))
  })
  return (
    <Dialog title={`Message ${client.name}`} onClose={onClose} footer={<>
      {place && <span className="muted small left">{place}</span>}
      <Button look={logged ? 'primary' : undefined} onClick={onNext}>{last ? 'Done' : logged ? 'Next client' : 'Skip'}</Button>
    </>}>
      <div className="stack">
        <TextField label="Message" area value={text} onChange={setText} maxLength={1500} />
        <div className="row wrap">
          {wa ? <a className="btn primary" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => log('whatsapp')}>Open in WhatsApp</a> : <Button disabled>No WhatsApp number</Button>}
          {mail ? <a className="btn" href={mail} onClick={() => log('email')}>Open in email</a> : <Button disabled>No email address</Button>}
          <Button onClick={() => navigator.clipboard.writeText(text).then(() => { log('copy'); toast('Message copied') }, () => toast('Copying is blocked here. Select the text and copy it.', true))}>Copy</Button>
          <Button look="quiet" icon="wand" busy={writing} onClick={withAi}>Write with AI</Button>
        </div>
        <p className="muted small">{logged ? 'Noted as reminded today. Press send in the app that opened.' : 'You check the message and press send yourself. Nothing goes out on its own.'}</p>
      </div>
    </Dialog>
  )
}

/** Prepares and stores a file, and says where it is. */
export async function fileFor(file: File | null): Promise<string | undefined> {
  if (!file) return undefined
  const ready = await prepareFile(file)
  return uploadFile(ready.blob, ready.extension)
}

// ---------------------------------------------------------------- Tax return

const returnOptions = Object.entries(returnLabels).map(([k, l]) => [k, `${k}: ${l}`] as const)
export const defaultReturnType: Record<ClientKind, ReturnType> = { individual: 'ITR12', sole_prop: 'ITR12', company: 'ITR14', sbc: 'ITR14', trust: 'ITR12T', turnover: 'TT03' }

export function periodOptions(type: ReturnType, today: string): Option[] {
  const year = Number(today.slice(0, 4))
  if (periodStyle(type) === 'month') return Array.from({ length: 30 }, (_, i) => monthOf(addMonths(`${monthOf(today)}-01`, 2 - i))).map((m) => [m, `${monthShort(m)} ${m.slice(0, 4)}`] as const)
  if (periodStyle(type) === 'payment') return [year + 1, year, year - 1].flatMap((y) => [[`${y}-P2`, `${y} second payment`] as const, [`${y}-P1`, `${y} first payment`] as const])
  return Array.from({ length: 7 }, (_, i) => String(year + 1 - i)).map((y) => [y, y] as const)
}

export function ReturnForm({ ret, preset, onClose }: { ret?: TaxReturn; preset?: Partial<TaxReturn>; onClose: () => void }) {
  const { today, data } = useApp()
  const clients = useClientMap()
  const [r, setR] = useState<TaxReturn>(() => {
    if (ret) return ret
    const client = clients.get(preset?.clientId ?? '')
    const type = preset?.type ?? (client ? defaultReturnType[client.kind] : 'VAT201')
    const period = preset?.period ?? (periodStyle(type) === 'month' ? monthOf(addMonths(today, -1)) : periodStyle(type) === 'payment' ? periodOptions(type, today)[0]![0] : String(Number(today.slice(0, 4)) - 1))
    return { id: newId(), clientId: '', status: 'in_progress', amount: null, workings: null, readyOn: null, filedOn: null, ...preset, type, period, dueOn: preset?.dueOn ?? usualDueDate(type, period, client) ?? '' }
  })
  const [amount, setAmount] = useState(() => (r.amount === null ? '' : moneyInput(Math.abs(r.amount))))
  const [way, setWay] = useState(r.amount !== null && r.amount < 0 ? 'refund' : 'pay')
  const [tried, setTried] = useState(false)
  const [asking, setAsking] = useState(false)
  const [busy, run] = useAction()
  const change = (patch: Partial<TaxReturn>) => setR((old) => {
    const next = { ...old, ...patch }
    if (patch.clientId && !ret && !preset?.type) next.type = defaultReturnType[clients.get(patch.clientId)!.kind]
    if (next.type !== old.type && periodStyle(next.type) !== periodStyle(old.type)) next.period = periodStyle(next.type) === 'month' ? monthOf(addMonths(today, -1)) : periodStyle(next.type) === 'payment' ? periodOptions(next.type, today)[0]![0] : String(Number(today.slice(0, 4)) - 1)
    if (next.type !== old.type || next.period !== old.period || next.clientId !== old.clientId) next.dueOn = usualDueDate(next.type, next.period, clients.get(next.clientId)) ?? (next.type === old.type && next.period === old.period ? next.dueOn : '')
    return next
  })
  const value = amount.trim() ? parseMoney(amount) : null
  const twin = data.returns.find((x) => x.id !== r.id && x.clientId === r.clientId && x.type === r.type && x.period === r.period)
  const errors = {
    clientId: r.clientId ? null : 'Choose a client.', dueOn: isDate(r.dueOn) ? null : 'Add the due date.',
    amount: amount.trim() && value === null ? 'Type an amount like 1250.00' : value !== null && value < 0 ? 'Leave out the minus and choose refund instead.' : null,
    twin: twin ? 'This client already has this return.' : null,
  }
  const submit = async () => {
    setTried(true)
    if (Object.values(errors).some(Boolean)) return
    const signed = value === null ? null : way === 'refund' ? -value : value
    // Workings belong to the amount they produced.
    const row = { ...r, amount: signed, workings: signed === r.amount ? r.workings : null }
    if (await run(() => save('returns', [row]), 'Return saved')) onClose()
  }
  const options = periodOptions(r.type, today)
  const filed = data.returns.some((x) => x.id === r.id && x.status === 'filed')
  return (
    <>
      <Dialog title={ret ? 'Edit return' : 'Add return'} onClose={onClose} onSubmit={submit} footer={<>
        {ret && <Button look="danger" className="left" onClick={() => setAsking(true)}>Delete</Button>}
        <Button onClick={onClose}>Cancel</Button><Button look="primary" type="submit" busy={busy}>Save</Button>
      </>}>
        <div className="grid-2">
          <div className="span-2"><ClientSelect value={r.clientId} onChange={(v) => change({ clientId: v })} error={tried ? errors.clientId : null} /></div>
          <SelectField className="span-2" label="Return" value={r.type} onChange={(v) => change({ type: v as ReturnType })} options={returnOptions} error={tried ? errors.twin : null} />
          <SelectField label={periodStyle(r.type) === 'month' ? 'Period ending' : 'Tax year'} value={r.period} onChange={(v) => change({ period: v })} options={options.some(([v]) => v === r.period) ? options : [[r.period, r.period], ...options]} />
          <TextField label="Due date" type="date" value={r.dueOn} onChange={(v) => change({ dueOn: v })} error={tried ? errors.dueOn : null} hint={usualDueDate(r.type, r.period, clients.get(r.clientId)) ? 'The usual SARS date. Check for public holidays.' : 'SARS announces this date each year.'} />
          <SelectField className="span-2" label="Step" value={r.status} onChange={(v) => setR(withStatus(r, v as ReturnStatus, today))} options={STATUS_ORDER.map((s) => [s, statusLabels[s]] as const)} />
          <MoneyField label="Amount" value={amount} onChange={setAmount} error={tried ? errors.amount : null} hint="Leave empty until you know it." />
          <SelectField label="This is" value={way} onChange={setWay} options={[['pay', 'To pay SARS'], ['refund', 'A refund from SARS']]} />
          {filed && <p className="note warn span-2">This return is already filed. Saving changes your record of it, not what SARS has.</p>}
        </div>
      </Dialog>
      {asking && ret && <Confirm title="Delete this return?" text="This cannot be undone." action="Delete" onClose={() => setAsking(false)} onYes={async () => { await remove('returns', [ret.id]); toast('Deleted'); onClose() }} />}
    </>
  )
}

// ---------------------------------------------------------------- QuickBooks

export function QuickBooks({ clientId = '', onClose }: { clientId?: string; onClose: () => void }) {
  const { data, today } = useApp()
  const [client, setClient] = useState(clientId)
  const [from, setFrom] = useState(`${monthOf(today)}-01`)
  const [to, setTo] = useState(today)
  const name = useClientMap().get(client)?.name ?? ''
  const rows = data.txs.filter((t) => t.clientId === client && t.date >= from && t.date <= to)
  return (
    <Dialog title="Sync to QuickBooks" onClose={onClose} footer={<><Button onClick={onClose}>Close</Button><Button look="primary" icon="download" disabled={!rows.length} onClick={() => { download(`quickbooks-${name.replace(/[^\p{L}\d]+/gu, '-').toLowerCase()}-${from}-to-${to}.csv`, toCsv(quickBooksRows(rows))); toast('File downloaded') }}>Download file</Button></>}>
      <div className="stack">
        <p>Download the file, then in QuickBooks Online open <b>Transactions</b>, <b>Bank transactions</b>, and choose <b>Upload from file</b>.</p>
        <ClientSelect value={client} onChange={setClient} />
        <div className="grid-2"><TextField label="From" type="date" value={from} onChange={setFrom} /><TextField label="To" type="date" value={to} onChange={setTo} /></div>
        {client && <p className="note plain">{rows.length === 0 ? 'Nothing in these dates.' : `${rows.length} ${rows.length === 1 ? 'transaction' : 'transactions'} will be in the file. Uploading the same dates twice makes copies in QuickBooks.`}</p>}
      </div>
    </Dialog>
  )
}
