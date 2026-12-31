import { useMemo, useState } from 'react'
import { useLocation, useSearchParams } from 'wouter'
import { count } from '../components/charts'
import { ClientSelect, MONTH_NAMES, newId, periodOptions, QuickBooks, ReturnForm, TxForm, useClientMap, useClients } from '../components/forms'
import { ImportBank } from '../components/ImportBank'
import { Steps } from '../components/Steps'
import { Button, Empty, MoneyField, PageHead, SelectField, Tabs, TextField, useAction } from '../components/ui'
import { reconcile, reconciledClients, vatFor } from '../domain/books'
import { CATEGORIES } from '../domain/categories'
import { usualDueDate } from '../domain/returns'
import type { TaxReturn, Tx } from '../domain/types'
import { save, useApp } from '../data/store'
import { download, toCsv } from '../lib/csv'
import { addMonths, formatDate, monthEnd, monthOf, quarterLabel, quarterOf } from '../lib/dates'
import { formatMoney, moneyInput, parseMoney } from '../lib/money'
import { matches } from '../lib/search'
import type { Step } from '../tax/types'

type Tab = 'transactions' | 'reconcile' | 'vat'

export function Bookkeeping() {
  const [params, setParams] = useSearchParams()
  const tab = (['reconcile', 'vat'].includes(params.get('tab') ?? '') ? params.get('tab') : 'transactions') as Tab
  const client = params.get('client') ?? ''
  const put = (key: string, value: string) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); return n }, { replace: true })
  const setClient = (v: string) => put('client', v)
  const [open, setOpen] = useState<'add' | 'import' | 'quickbooks' | null>(null)
  const [, go] = useLocation()
  return (
    <>
      <PageHead title="Bookkeeping" text="Money in, money out, bank checks and VAT">
        <Button onClick={() => setOpen('quickbooks')}>QuickBooks</Button>
        <Button icon="upload" onClick={() => setOpen('import')}>Import bank CSV</Button>
        <Button look="primary" icon="plus" onClick={() => setOpen('add')}>Add transaction</Button>
      </PageHead>
      <div className="stack">
        <Tabs label="Bookkeeping" value={tab} onChange={(v) => put('tab', v === 'transactions' ? '' : v)} options={[['transactions', 'Transactions'], ['reconcile', 'Reconcile'], ['vat', 'VAT']]} />
        {tab === 'transactions' && <Transactions client={client} setClient={setClient} />}
        {tab === 'reconcile' && <Reconcile client={client} setClient={setClient} />}
        {tab === 'vat' && <VatPanel client={client} setClient={setClient} />}
      </div>
      {open === 'add' && <TxForm clientId={client} onClose={() => setOpen(null)} />}
      {open === 'quickbooks' && <QuickBooks clientId={client} onClose={() => setOpen(null)} />}
      {open === 'import' && <ImportBank clientId={client} onClose={() => setOpen(null)} onDone={(id) => { setOpen(null); go(`/categorizer?client=${id}`) }} />}
    </>
  )
}

interface PanelProps { client: string; setClient: (v: string) => void }

function Transactions({ client, setClient }: PanelProps) {
  const { data, today } = useApp()
  const names = useClientMap()
  const [text, setText] = useState('')
  const [month, setMonth] = useState('')
  const [show, setShow] = useState('')
  const [more, setMore] = useState(50)
  const [editing, setEditing] = useState<Tx | null>(null)
  const months = useMemo(() => [...new Set(data.txs.map((t) => monthOf(t.date)))].sort().reverse(), [data.txs])
  const list = useMemo(() => {
    const asMoney = parseMoney(text)
    return data.txs.filter((t) => (!client || t.clientId === client) && (!month || monthOf(t.date) === month)
      && (!show || (show === 'none' ? !t.category : show === 'in' ? t.type === 'income' : show === 'out' ? t.type === 'expense' : t.category === show))
      && (matches(text, t.description, names.get(t.clientId)?.name) || (asMoney !== null && Math.abs(asMoney) === Math.abs(t.amount))))
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
  }, [data.txs, names, client, month, show, text])
  const moneyIn = list.reduce((s, t) => s + (t.type === 'income' ? t.amount : 0), 0)
  const moneyOut = list.reduce((s, t) => s + (t.type === 'expense' ? t.amount : 0), 0)
  const exportAll = () => download(`transactions-${today}.csv`, toCsv([
    ['Date', 'Client', 'Description', 'Money', 'Amount', 'VAT in amount', 'VAT type', 'Category', 'Receipt attached'],
    ...list.map((t) => [t.date, names.get(t.clientId)?.name ?? '', t.description, t.type === 'income' ? 'In' : 'Out', moneyInput(t.amount), moneyInput(t.vat), t.treatment, t.category ?? '', t.filePath ? 'Yes' : 'No']),
  ]))
  return (
    <section className="card stack">
      <div className="filters">
        <TextField label="Search" value={text} onChange={(v) => { setText(v); setMore(50) }} placeholder="Name or amount" />
        <ClientSelect value={client} onChange={setClient} blank="All clients" />
        <SelectField label="Month" value={month} onChange={setMonth} blank="All months" options={months.map((m) => [m, `${MONTH_NAMES[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`] as const)} />
        <SelectField label="Show" value={show} onChange={setShow} blank="Everything" options={[['none', 'Not sorted yet'], ['in', 'Money in'], ['out', 'Money out'], ...CATEGORIES.map((c) => [c.name, c.name] as const)]} />
        <Button icon="download" onClick={exportAll} disabled={!list.length}>Export</Button>
      </div>
      {list.length ? <>
        <p className="muted small num">{count(list.length)} {list.length === 1 ? 'transaction' : 'transactions'}. In {formatMoney(moneyIn)}, out {formatMoney(moneyOut)}, difference {formatMoney(moneyIn - moneyOut)}.</p>
        <table className="table">
          <thead><tr><th>Description</th>{!client && <th>Client</th>}<th>Date</th><th>Category</th><th className="n">VAT</th><th className="n">Amount</th></tr></thead>
          <tbody>{list.slice(0, more).map((t) => (
            <tr key={t.id}>
              <td><button type="button" className="link" onClick={() => setEditing(t)}>{t.description}</button></td>
              {!client && <td className="muted small">{names.get(t.clientId)?.name}</td>}
              <td className="muted small">{formatDate(t.date)}</td>
              <td>{t.category ?? <span className="pill warn">Not sorted yet</span>}</td>
              <td className="n muted hide-s" data-l="VAT">{t.vat ? formatMoney(t.vat) : ''}</td>
              <td className={t.type === 'income' ? 'n in' : 'n'}>{formatMoney(t.type === 'income' ? t.amount : -t.amount)}</td>
            </tr>
          ))}</tbody>
        </table>
        {list.length > more && <Button full onClick={() => setMore(more + 100)}>Show more ({count(list.length - more)})</Button>}
      </> : <Empty title={data.txs.length ? 'Nothing matches' : 'No transactions yet'} text={data.txs.length ? 'Try other filters.' : 'Import a bank CSV or add one by hand.'} />}
      {editing && <TxForm tx={editing} onClose={() => setEditing(null)} />}
    </section>
  )
}

function Reconcile({ client, setClient }: PanelProps) {
  const { data, today } = useApp()
  const clients = useClients()
  const quarters = useMemo(() => Array.from({ length: 9 }, (_, i) => quarterOf(addMonths(`${monthOf(today)}-01`, -3 * i))), [today])
  const [quarter, setQuarter] = useState(quarters[0]!)
  const done = useMemo(() => reconciledClients(data, quarter), [data, quarter])
  const saved = data.reconciliations.find((r) => r.clientId === client && r.quarter === quarter)
  return (
    <div className="split">
      <section className="card stack">
        <div><h2>Check against the bank</h2><p className="sub">The books must match the bank statement to the cent.</p></div>
        <ClientSelect value={client} onChange={setClient} />
        <SelectField label="Quarter" value={quarter} onChange={setQuarter} options={quarters.map((q) => [q, quarterLabel(q)] as const)} />
        {client && <ReconcileForm key={`${client}${quarter}${saved?.id}`} client={client} quarter={quarter} previous={data.reconciliations.find((r) => r.clientId === client && r.quarter === quarters[quarters.indexOf(quarter) + 1])?.statement} />}
      </section>
      <section className="card">
        <div className="card-head"><div><h2>{done.size} of {clients.length} done</h2><p className="sub">{quarterLabel(quarter)}</p></div></div>
        <ul className="people">{[...clients].sort((a, b) => Number(done.has(a.id)) - Number(done.has(b.id))).map((c) => <li key={c.id}><div style={{ minHeight: 50 }}><button type="button" className="link" onClick={() => { setClient(c.id); window.scrollTo({ top: 0 }) }}>{c.name}</button><span className={done.has(c.id) ? 'pill good age' : 'pill warn age'}>{done.has(c.id) ? 'Matches' : 'Open'}</span></div></li>)}</ul>
      </section>
    </div>
  )
}

function ReconcileForm({ client, quarter, previous }: { client: string; quarter: string; previous?: number }) {
  const { data } = useApp()
  const saved = data.reconciliations.find((r) => r.clientId === client && r.quarter === quarter)
  const [id] = useState(() => saved?.id ?? newId())
  const [opening, setOpening] = useState(saved ? moneyInput(saved.opening) : previous !== undefined ? moneyInput(previous) : '')
  const [statement, setStatement] = useState(saved ? moneyInput(saved.statement) : '')
  const [busy, run] = useAction()
  const o = opening.trim() ? parseMoney(opening) : null
  const s = statement.trim() ? parseMoney(statement) : null
  const v = reconcile(data, client, quarter, { opening: o ?? 0, statement: s })
  const unsaved = !saved || saved.opening !== o || saved.statement !== s
  return (
    <>
      <div className="grid-2">
        <MoneyField label="Bank balance at the start" value={opening} onChange={setOpening} hint={!saved && previous !== undefined ? 'Taken from the end of last quarter.' : 'Use a minus if overdrawn.'} />
        <MoneyField label="Bank balance at the end" value={statement} onChange={setStatement} hint="From the bank statement." />
      </div>
      <dl className="facts num">
        <div><dt>Money in</dt><dd>{formatMoney(v.moneyIn)}</dd></div>
        <div><dt>Money out</dt><dd>{formatMoney(-v.moneyOut)}</dd></div>
        <div><dt>Books say</dt><dd>{o === null ? 'Add the start balance' : formatMoney(v.closing)}</dd></div>
        <div><dt>Difference</dt><dd>{o === null || v.difference === null ? '' : formatMoney(v.difference)}</dd></div>
      </dl>
      {o !== null && v.difference !== null && (v.difference === 0 ? <p className="note good">The books match the bank{unsaved ? '. Save it to finish.' : '.'}</p> : <p className="note warn">{formatMoney(Math.abs(v.difference))} {v.difference > 0 ? 'more in the bank than in the books. Look for missing income or an expense entered twice.' : 'less in the bank than in the books. Look for a missing expense or income entered twice.'}</p>)}
      <Button look="primary" busy={busy} disabled={o === null || s === null || !unsaved} onClick={() => run(() => save('reconciliations', [{ id, clientId: client, quarter, opening: o!, statement: s! }]), 'Saved')}>Save</Button>
    </>
  )
}

function VatPanel({ client, setClient }: PanelProps) {
  const { data, today } = useApp()
  const names = useClientMap()
  const who = names.get(client)?.vatRegistered ? names.get(client) : undefined
  const [end, setEnd] = useState(monthOf(addMonths(`${monthOf(today)}-01`, -1)))
  const [length, setLength] = useState('2')
  const [result, setResult] = useState<TaxReturn | null>(null)
  const from = addMonths(`${end}-01`, 1 - Number(length))
  const to = monthEnd(`${end}-01`)
  const v = who ? vatFor(data, who.id, from, to) : null
  const inPeriod = who ? data.txs.filter((t) => t.clientId === who.id && t.date >= from && t.date <= to) : []
  const unsorted = inPeriod.filter((t) => !t.category).length
  const noFile = inPeriod.filter((t) => t.type === 'expense' && t.vat !== 0 && !t.filePath).length
  const steps: Step[] = v ? [
    { label: 'Standard-rated sales, with VAT', note: 'VAT201 field 1', amount: v.field1 }, { label: 'Zero-rated sales', note: 'Field 2', amount: v.field2 }, { label: 'Exempt sales', note: 'Field 3', amount: v.field3 },
    { label: 'VAT on sales', note: 'Field 4', amount: v.outputVat, kind: 'total' },
    { label: 'VAT on equipment', note: 'Field 14', amount: v.field14 }, { label: 'VAT on other purchases', note: 'Field 15', amount: v.field15 }, { label: 'VAT you can claim', amount: v.inputVat, kind: 'total' },
    { label: v.due < 0 ? 'Refund from SARS' : 'Pay SARS', amount: Math.abs(v.due), kind: 'total' },
  ] : []
  const add = () => {
    if (!who || !v) return
    const old = data.returns.find((r) => r.clientId === who.id && r.type === 'VAT201' && r.period === end)
    setResult({ ...(old ?? { id: newId(), clientId: who.id, type: 'VAT201', period: end, dueOn: usualDueDate('VAT201', end, who)!, status: 'in_progress', readyOn: null, filedOn: null }), amount: v.due, workings: steps })
  }
  return (
    <div className="split">
      <section className="card stack">
        <div><h2>VAT return</h2><p className="sub">Added up from the books</p></div>
        <ClientSelect value={who?.id ?? ''} onChange={setClient} filter={(c) => c.vatRegistered} hint="Only clients registered for VAT." />
        <div className="grid-2">
          <SelectField label="Period ends" value={end} onChange={setEnd} options={periodOptions('VAT201', today)} />
          <SelectField label="Covers" value={length} onChange={setLength} options={[['2', '2 months'], ['1', '1 month'], ['6', '6 months'], ['12', '12 months']]} />
        </div>
        <p className="muted small">{formatDate(from)} to {formatDate(to)}, by invoice date.</p>
        {unsorted > 0 && <p className="note warn">{unsorted} {unsorted === 1 ? 'transaction has' : 'transactions have'} no category yet, so {unsorted === 1 ? 'its' : 'their'} VAT is not counted.</p>}
        {noFile > 0 && <p className="note plain">{noFile} {noFile === 1 ? 'claim has' : 'claims have'} no receipt attached here. SARS only allows a claim with a valid tax invoice.</p>}
      </section>
      <section className="card stack">
        {v ? <>
          <div className="answer"><span>{v.due < 0 ? 'Refund from SARS' : 'Pay SARS'}</span><strong className="num">{formatMoney(Math.abs(v.due))}</strong></div>
          <Steps steps={steps} />
          <Button look="primary" onClick={add}>Add to tax returns</Button>
        </> : <Empty title="Choose a client" text="The VAT return appears here." />}
      </section>
      {result && <ReturnForm key={result.id} {...(data.returns.some((r) => r.id === result.id) ? { ret: result } : { preset: result })} onClose={() => setResult(null)} />}
    </div>
  )
}
