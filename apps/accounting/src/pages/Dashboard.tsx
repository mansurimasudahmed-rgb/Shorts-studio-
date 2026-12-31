import { useMemo, useState } from 'react'
import { Link } from 'wouter'
import { count, DocBars, Gauge, MiniBars, Ring, Spark } from '../components/charts'
import { QuickBooks, RequestDocs, useClientMap } from '../components/forms'
import { Bell, ClientSearch } from '../components/Shell'
import { Avatar, Button, Icon } from '../components/ui'
import { dashboard, docsByMonth, docYears, lastMonths, type OwingClient } from '../domain/dashboard'
import { defaultSettings, type Tx } from '../domain/types'
import { useApp } from '../data/store'
import { formatDate, greeting, monthLong, monthOf } from '../lib/dates'
import { formatMoney, formatPercent } from '../lib/money'

export const chaseText = (c: OwingClient) =>
  c.state === 'done' ? 'All documents in' : c.state === 'overdue' ? 'Overdue' : c.state === 'reminded' ? 'Reminder sent' : `${c.missing} ${c.missing === 1 ? 'file' : 'files'} missing`

export function Dashboard() {
  const { data, profile, today } = useApp()
  const v = useMemo(() => dashboard(data, profile?.settings ?? defaultSettings, today), [data, profile, today])
  const [asking, setAsking] = useState(false)
  const [quickBooks, setQuickBooks] = useState<string | null>(null)
  const first = profile?.fullName.split(' ')[0] ?? ''
  const plural = (n: number, one: string, many: string) => `${count(n)} ${n === 1 ? one : many}`
  const list = useMemo(() => {
    // As in the design: one client who is done, then those who still owe.
    const done = v.chase.filter((c) => c.state === 'done').slice(0, 1)
    const open = v.chase.filter((c) => c.state !== 'done')
    return [...open.slice(0, 4 - done.length), ...done]
  }, [v])

  return (
    <>
      <header className="head">
        <div className="head-text"><h1>{greeting()}, {first}</h1><p>{plural(v.returnsReady, 'return', 'returns')} ready. {v.toChase ? `${plural(v.toChase, 'client still owes', 'clients still owe')} documents.` : 'No client owes documents.'}</p></div>
        <div className="head-tools"><ClientSearch /><Bell /><Button look="dark" onClick={() => setAsking(true)}>Request docs</Button></div>
      </header>

      {data.clients.length === 0 && <div className="note" style={{ marginBottom: 20 }}>Your books are empty. <Link href="/clients">Add your first client</Link>, then import a bank statement or add a receipt.</div>}

      <div className="dash">
        <section className="stats" aria-label="This year at a glance">
          <Link href="/reminders" className="stat lilac">
            <span className="bubble"><Icon of="fileIn" size={21} color="#7c3aed" /></span>
            {v.docsChange !== null && <span className={v.docsChange < 0 ? 'trend down' : 'trend'} title="This month so far against the same days last month"><Icon of={v.docsChange < 0 ? 'down' : 'up'} size={11} />{Math.abs(v.docsChange)}%<span className="sr">{v.docsChange < 0 ? 'fewer' : 'more'} than the same days last month</span></span>}
            <span className="label">Documents collected</span><span className="value num">{count(v.docsTotal)}</span>
          </Link>
          <Link href="/categorizer" className="stat mint"><Ring share={v.aiShare} /><span className="label">Categorized by AI</span><span className="value num">{count(v.aiCount)}</span></Link>
          <Link href="/returns" className="stat peach"><span className="bubble"><Icon of="file" size={21} color="#e85917" /></span><span className="label">Returns ready</span><span className="foot"><span className="value num">{count(v.returnsReady)}</span><MiniBars months={v.returnsByMonth} /></span></Link>
          <Link href="/settings" className="stat sky" title="An estimate, using the minutes per task in Settings"><span className="bubble"><Icon of="hourglass" size={21} color="#2f63c9" /></span><span className="label">Hours saved <small>(estimate)</small></span><span className="foot"><span className="value num">{count(Math.round(v.hoursSaved))}</span><Spark months={v.hoursByMonth} /></span></Link>
        </section>

        <div className="dash-2">
          <DocsCard />
          <ReceiptCard tx={v.lastReceipt} onQuickBooks={(id) => setQuickBooks(id)} />
        </div>

        <div className="dash-3">
          <section className="card">
            <div className="card-head"><div><h2>Expenses by category</h2><p className="sub">{monthLong(v.expenses.month)}, before VAT</p></div></div>
            {v.expenses.rows.length ? (
              <ul className="hbars">
                {v.expenses.rows.map((r) => <li key={r.name} title={formatMoney(r.amount)}><span>{r.name}</span><span className="bar" aria-hidden="true"><i style={{ width: `${(r.amount / v.expenses.rows[0]!.amount) * 100}%` }} /></span><b className="num" aria-label={`${formatPercent(Math.round(r.share / 100) * 100)}, ${formatMoney(r.amount)}`}>{Math.round(r.share / 100)}%</b></li>)}
              </ul>
            ) : <p className="sub">No expenses yet.</p>}
          </section>
          <section className="card">
            <div className="card-head"><div><h2>Books reconciled</h2><p className="sub">This quarter</p></div></div>
            <Gauge share={v.reconciled.share} label={`${v.reconciled.done} of ${plural(v.reconciled.of, 'client', 'clients')}`} />
            <div className="push"><Link className="link" href="/bookkeeping?tab=reconcile">Open reconciling</Link></div>
          </section>
          <section className="card">
            <div className="card-head"><h2>AI doc reminders</h2><Link className="link" href="/reminders">See all</Link></div>
            {list.length ? (
              <ul className="people">
                {list.map((c) => (
                  <li key={c.client.id}><Link href={`/clients/${c.client.id}`}><Avatar name={c.client.name} /><span><b>{c.client.name}</b><small>{chaseText(c)}</small></span><span className="age">{c.state === 'done' ? <><Icon of="check" size={13} /><span className="sr">Done</span></> : <span title={c.state === 'overdue' ? `${c.days} days late` : `${c.days} days ago`}>{c.days}d</span>}</span></Link></li>
                ))}
              </ul>
            ) : <p className="sub">No documents asked for yet. Use Request docs to start.</p>}
          </section>
        </div>
      </div>

      {asking && <RequestDocs onClose={() => setAsking(false)} />}
      {quickBooks !== null && <QuickBooks clientId={quickBooks} onClose={() => setQuickBooks(null)} />}
    </>
  )
}

function DocsCard() {
  const { data, today } = useApp()
  const [pick, setPick] = useState('recent')
  const years = useMemo(() => docYears(data, today), [data, today])
  const months = useMemo(() => docsByMonth(data, pick === 'recent' ? lastMonths(today, 8) : Array.from({ length: 12 }, (_, i) => `${pick}-${String(i + 1).padStart(2, '0')}`)), [data, today, pick])
  return (
    <section className="card">
      <div className="card-head">
        <div><h2>Documents collected</h2><p className="sub">Per month</p></div>
        <select className="pick" aria-label="Months to show" value={pick} onChange={(e) => setPick(e.target.value)}><option value="recent">Last 8 months</option>{years.map((y) => <option key={y} value={y}>{y}</option>)}</select>
      </div>
      <DocBars months={months} now={monthOf(today)} />
    </section>
  )
}

export function Paper({ tx }: { tx: Pick<Tx, 'description' | 'date' | 'items' | 'amount' | 'vat'> }) {
  const plain = (c: number) => formatMoney(c).replace('R', '')
  const lines = tx.items?.length ? tx.items.slice(0, 4) : [{ label: 'Before VAT', amount: tx.amount - tx.vat }, { label: 'VAT', amount: tx.vat }]
  return (
    <div className="paper-wrap"><div className="paper">
      <b>{tx.description}</b><time dateTime={tx.date}>{tx.date.split('-').reverse().join('/')}</time>
      {lines.map((l, i) => <div key={i}><span>{l.label}</span><span>{plain(l.amount)}</span></div>)}
      <div className="total"><span>TOTAL</span><span>{plain(tx.amount)}</span></div>
    </div></div>
  )
}

function ReceiptCard({ tx, onQuickBooks }: { tx: Tx | null; onQuickBooks: (clientId: string) => void }) {
  const client = useClientMap().get(tx?.clientId ?? '')
  return (
    <section className="card">
      <div className="card-head"><div><h2>AI Receipt Reader</h2><p className="sub">{tx ? `${client?.name ?? ''} · ${formatDate(tx.date)}` : 'No receipts yet'}</p></div><Link href="/receipts" className="pill" style={{ textDecoration: 'none', color: 'inherit' }}><Icon of="wand" size={13} />AI</Link></div>
      {tx ? (
        <>
          <Paper tx={tx} />
          <dl className="facts" style={{ marginTop: 12 }}>
            <div><dt>Category</dt><dd>{tx.category ?? 'Not sorted yet'}{tx.confidence !== null && <em title="How sure the suggestion was">{tx.confidence}%</em>}</dd></div>
            <div><dt>Amount</dt><dd className="num">{formatMoney(tx.amount)}</dd></div>
          </dl>
          <div className="push"><Button look="primary" full onClick={() => onQuickBooks(tx.clientId)}>Sync to QuickBooks</Button></div>
        </>
      ) : <div className="empty"><p>Add a photo of a receipt and check what was read before saving it.</p><Link className="btn primary" href="/receipts">Add a receipt</Link></div>}
    </section>
  )
}
