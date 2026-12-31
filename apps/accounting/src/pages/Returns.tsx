import { useMemo, useState } from 'react'
import { useSearchParams } from 'wouter'
import { ReturnForm, useClientMap } from '../components/forms'
import { Steps } from '../components/Steps'
import { TaxCalculator } from '../components/TaxCalculator'
import { Button, Dialog, Empty, PageHead, SelectField, Tabs, TextField, useAction } from '../components/ui'
import { attention } from '../domain/dashboard'
import { openDocs } from '../domain/reminders'
import { periodLabel, STATUS_ORDER, withStatus } from '../domain/returns'
import { returnLabels, statusLabels, type ReturnStatus, type TaxReturn } from '../domain/types'
import { save, useApp } from '../data/store'
import { download, toCsv } from '../lib/csv'
import { daysBetween, formatDate } from '../lib/dates'
import { formatMoney, moneyInput } from '../lib/money'

const NEXT: Partial<Record<ReturnStatus, [ReturnStatus, string]>> = { missing_docs: ['in_progress', 'Documents are in'], in_progress: ['ready', 'Mark ready'], ready: ['filed', 'Mark filed'] }
const LOOK: Record<ReturnStatus, string> = { missing_docs: 'pill warn', in_progress: 'pill info', ready: 'pill good', filed: 'pill' }

export function Returns() {
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'calculator' ? 'calculator' : 'returns'
  const put = (key: string, value: string) => setParams((p) => { const n = new URLSearchParams(p); if (value) n.set(key, value); else n.delete(key); return n }, { replace: true })
  const [adding, setAdding] = useState(false)
  return (
    <>
      <PageHead title="Tax returns" text="Follow each return, and work out the tax"><Button look="primary" icon="plus" onClick={() => setAdding(true)}>Add return</Button></PageHead>
      <div className="stack">
        <Tabs label="Tax returns" value={tab} onChange={(v) => put('tab', v === 'returns' ? '' : v)} options={[['returns', 'Returns'], ['calculator', 'Tax calculator']]} />
        {tab === 'returns' ? <List /> : <TaxCalculator client={params.get('client') ?? ''} setClient={(v) => put('client', v)} />}
      </div>
      {adding && <ReturnForm onClose={() => setAdding(false)} />}
    </>
  )
}

function List() {
  const { data, today } = useApp()
  const names = useClientMap()
  const [status, setStatus] = useState('open')
  const [text, setText] = useState('')
  const [more, setMore] = useState(50)
  const [editing, setEditing] = useState<TaxReturn | null>(null)
  const [working, setWorking] = useState<TaxReturn | null>(null)
  const urgent = useMemo(() => new Set(attention(data, today).map((r) => r.id)), [data, today])
  const counts = useMemo(() => { const c: Record<string, number> = {}; for (const r of data.returns) c[r.status] = (c[r.status] ?? 0) + 1; return c }, [data.returns])
  const q = text.trim().toLowerCase()
  const list = data.returns.filter((r) => (status === 'open' ? r.status !== 'filed' : status === 'urgent' ? urgent.has(r.id) : !status || r.status === status) && (!q || `${names.get(r.clientId)?.name} ${r.type} ${returnLabels[r.type]}`.toLowerCase().includes(q)))
    .sort((a, b) => (status === 'filed' ? b.dueOn.localeCompare(a.dueOn) : a.dueOn.localeCompare(b.dueOn)) || a.id.localeCompare(b.id))
  const due = (r: TaxReturn) => {
    if (r.status === 'filed') return r.filedOn ? `Filed ${formatDate(r.filedOn)}` : 'Filed'
    const d = daysBetween(today, r.dueOn)
    return `${formatDate(r.dueOn)}${d < 0 ? `, ${-d} ${d === -1 ? 'day' : 'days'} late` : d <= 14 ? `, ${d === 0 ? 'today' : `${d} ${d === 1 ? 'day' : 'days'} left`}` : ''}`
  }
  const exportAll = () => download(`tax-returns-${today}.csv`, toCsv([['Client', 'Return', 'Period', 'Due', 'Step', 'Amount (minus is a refund)', 'Filed on'], ...list.map((r) => [names.get(r.clientId)?.name ?? '', r.type, periodLabel(r.period), r.dueOn, statusLabels[r.status], r.amount === null ? '' : moneyInput(r.amount), r.filedOn ?? ''])]))
  return (
    <section className="card stack">
      <div className="filters">
        <TextField label="Search" value={text} onChange={setText} placeholder="Client or return" />
        <SelectField label="Show" value={status} onChange={(v) => { setStatus(v); setMore(50) }} blank="All returns" options={[['open', 'Not filed yet'], ['urgent', `Late or due in 14 days (${urgent.size})`], ...STATUS_ORDER.map((s) => [s, `${statusLabels[s]} (${counts[s] ?? 0})`] as const)]} />
        <Button icon="download" onClick={exportAll} disabled={!list.length}>Export</Button>
      </div>
      {list.length ? <table className="table">
        <thead><tr><th>Client</th><th>Return</th><th>Due</th><th>Step</th><th className="n">Amount</th><th /></tr></thead>
        <tbody>{list.slice(0, more).map((r) => (
          <tr key={r.id}>
            <td><button type="button" className="link" onClick={() => setEditing(r)}>{names.get(r.clientId)?.name}</button></td>
            <td><span title={returnLabels[r.type]}>{r.type}</span> <span className="muted small">{periodLabel(r.period)}</span></td>
            <td className="small" style={{ color: urgent.has(r.id) ? 'var(--red)' : 'var(--ink-3)' }}>{due(r)}</td>
            <td><span className={LOOK[r.status]}>{statusLabels[r.status]}</span></td>
            <td className="n">{r.amount === null ? '' : r.workings ? <button type="button" className="link" onClick={() => setWorking(r)} title="See the working">{amountText(r.amount)}</button> : amountText(r.amount)}</td>
            <td className="act"><Move ret={r} waiting={openDocs(data, r.clientId).length} /></td>
          </tr>
        ))}</tbody>
      </table> : <Empty title={data.returns.length ? 'Nothing here' : 'No returns yet'} text={data.returns.length ? 'Try another filter.' : 'Add a return to follow it from documents to filing.'} />}
      {list.length > more && <Button full onClick={() => setMore(more + 100)}>Show more ({list.length - more})</Button>}
      {editing && <ReturnForm ret={editing} onClose={() => setEditing(null)} />}
      {working && <Dialog title={`${working.type} ${periodLabel(working.period)}`} onClose={() => setWorking(null)}><p className="muted" style={{ marginBottom: 10 }}>{names.get(working.clientId)?.name}</p><Steps steps={working.workings ?? []} /></Dialog>}
    </section>
  )
}

const amountText = (amount: number) => (amount < 0 ? `${formatMoney(-amount)} refund` : formatMoney(amount))

function Move({ ret, waiting }: { ret: TaxReturn; waiting: number }) {
  const today = useApp((s) => s.today)
  const [busy, run] = useAction()
  const next = NEXT[ret.status]
  if (!next) return null
  return <Button busy={busy} title={ret.status === 'missing_docs' && waiting ? `${waiting} still to come` : undefined} onClick={() => run(() => save('returns', [withStatus(ret, next[0], today)]), next[0] === 'filed' ? 'Marked as filed. Remember to submit it on eFiling.' : `Moved to ${statusLabels[next[0]].toLowerCase()}`)}>{next[1]}</Button>
}
