import { useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { ClientForm, fileFor, FilePick, RequestDocs, ReturnForm, SendReminder, TxForm } from '../components/forms'
import { Button, Confirm, Empty, PageHead, useAction } from '../components/ui'
import { profitFor, reconcile } from '../domain/books'
import { emailLink, whatsappLink } from '../domain/reminders'
import { financialYear, periodLabel } from '../domain/returns'
import { kindLabels, statusLabels, type Client, type Doc, type TaxReturn, type Tx } from '../domain/types'
import { openFile, receiveDocs, remove, save, toast, useApp } from '../data/store'
import { formatDate, quarterOf } from '../lib/dates'
import { formatMoney } from '../lib/money'

export function ClientPage({ id }: { id: string }) {
  const { data, today } = useApp()
  const client = data.clients.find((c) => c.id === id)
  const [, go] = useLocation()
  const [open, setOpen] = useState<'edit' | 'delete' | 'docs' | 'remind' | 'tx' | 'return' | null>(null)
  const [ret, setRet] = useState<TaxReturn | null>(null)
  const [tx, setTx] = useState<Tx | null>(null)
  const [busy, run] = useAction()
  const own = useMemo(() => ({
    docs: data.docs.filter((d) => d.clientId === id).sort((a, b) => Number(!!a.receivedOn) - Number(!!b.receivedOn) || (b.receivedOn ?? b.requestedOn).localeCompare(a.receivedOn ?? a.requestedOn)),
    txs: data.txs.filter((t) => t.clientId === id).sort((a, b) => b.date.localeCompare(a.date)),
    returns: data.returns.filter((r) => r.clientId === id).sort((a, b) => b.dueOn.localeCompare(a.dueOn)),
  }), [data, id])
  if (!client) return <Empty title="This client is not here" text="They may have been deleted."><Link className="btn" href="/clients">All clients</Link></Empty>

  const y = Number(today.slice(0, 4))
  const year = financialYear(client.yearEnd, y).to >= today ? financialYear(client.yearEnd, y) : financialYear(client.yearEnd, y + 1)
  const profit = profitFor(data, id, year.from, year.to)
  const books = reconcile(data, id, quarterOf(today))
  const waiting = own.docs.filter((d) => !d.receivedOn)
  const wa = whatsappLink(client.phone, '')
  const mail = emailLink(client.email, '', '')
  const facts: [string, React.ReactNode][] = [
    ['Contact', client.contact], ['WhatsApp', wa ? <a href={wa.split('?')[0]} target="_blank" rel="noopener noreferrer">{client.phone}</a> : client.phone], ['Email', mail ? <a href={`mailto:${client.email}`}>{client.email}</a> : client.email],
    ['Income tax number', client.taxNumber], ['VAT number', client.vatRegistered ? client.vatNumber || 'Registered, number missing' : 'Not registered'], ['Financial year', `${formatDate(year.from)} to ${formatDate(year.to)}`], ['Notes', client.notes],
  ]
  return (
    <>
      <PageHead title={client.name} text={`${kindLabels[client.kind]}${client.archived ? ', archived' : ''}`}>
        <Button onClick={() => setOpen('edit')}>Edit</Button>
        <Button look="dark" onClick={() => setOpen('docs')}>Request docs</Button>
      </PageHead>
      <div className="split">
        <section className="card">
          <div className="card-head"><h2>This financial year</h2></div>
          <dl className="facts">
            <div><dt>Income</dt><dd className="num">{formatMoney(profit.income)}</dd></div>
            <div><dt>Expenses</dt><dd className="num">{formatMoney(profit.expenses)}</dd></div>
            <div><dt>{profit.profit < 0 ? 'Loss' : 'Profit'}</dt><dd className="num">{formatMoney(Math.abs(profit.profit))}</dd></div>
            <div><dt>Bank reconciled this quarter</dt><dd>{books.done ? 'Yes' : 'Not yet'}</dd></div>
          </dl>
          <p className="muted small" style={{ marginTop: 10 }}>Before VAT. Equipment, tax payments, loans and drawings are left out.{profit.uncategorized > 0 && ` ${profit.uncategorized} not sorted yet, counted as they are.`}</p>
          <div className="row wrap push"><Link className="btn" href={`/bookkeeping?client=${id}`}>Transactions</Link><Link className="btn" href={`/returns?tab=calculator&client=${id}`}>Work out tax</Link></div>
        </section>
        <section className="card"><div className="card-head"><h2>Details</h2></div><dl className="facts">{facts.filter(([, v]) => v).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></section>
      </div>

      <div className="stack" style={{ marginTop: 20 }}>
        <section className="card">
          <div className="card-head"><div><h2>Documents</h2><p className="sub">{waiting.length ? `${waiting.length} still to come` : 'Nothing owed'}</p></div>{waiting.length > 0 && <Button onClick={() => setOpen('remind')}>Send reminder</Button>}</div>
          <DocTable docs={own.docs} />
        </section>
        <section className="card">
          <div className="card-head"><h2>Tax returns</h2><Button icon="plus" onClick={() => setOpen('return')}>Add return</Button></div>
          {own.returns.length ? (
            <table className="table"><thead><tr><th>Return</th><th>Due</th><th>Step</th><th className="n">Amount</th></tr></thead><tbody>
              {own.returns.slice(0, 12).map((r) => <tr key={r.id}><td><button type="button" className="link" onClick={() => setRet(r)}>{r.type} {periodLabel(r.period)}</button></td><td className="muted small" data-l="Due">{formatDate(r.dueOn)}</td><td className="muted small">{statusLabels[r.status]}</td><td className="n">{r.amount === null ? '' : formatMoney(r.amount)}</td></tr>)}
            </tbody></table>
          ) : <p className="muted">No returns yet.</p>}
        </section>
        <section className="card">
          <div className="card-head"><h2>Latest transactions</h2><Button icon="plus" onClick={() => setOpen('tx')}>Add transaction</Button></div>
          {own.txs.length ? (
            <table className="table"><thead><tr><th>Description</th><th>Date</th><th>Category</th><th className="n">Amount</th></tr></thead><tbody>
              {own.txs.slice(0, 8).map((t) => <tr key={t.id}><td><button type="button" className="link" onClick={() => setTx(t)}>{t.description}</button></td><td className="muted small">{formatDate(t.date)}</td><td className="muted small">{t.category ?? 'Not sorted yet'}</td><td className={t.type === 'income' ? 'n in' : 'n'}>{formatMoney(t.type === 'income' ? t.amount : -t.amount)}</td></tr>)}
            </tbody></table>
          ) : <p className="muted">No transactions yet.</p>}
        </section>
        <div className="row wrap">
          <Button busy={busy} onClick={() => run(() => save('clients', [{ ...client, archived: !client.archived }]), client.archived ? 'Client is active again' : 'Client archived')}>{client.archived ? 'Make active again' : 'Archive client'}</Button>
          <Button look="danger" onClick={() => setOpen('delete')}>Delete client</Button>
        </div>
      </div>

      {open === 'edit' && <ClientForm client={client} onClose={() => setOpen(null)} />}
      {open === 'docs' && <RequestDocs clientId={id} onClose={() => setOpen(null)} />}
      {open === 'remind' && <SendReminder clientIds={[id]} onClose={() => setOpen(null)} />}
      {open === 'tx' && <TxForm clientId={id} onClose={() => setOpen(null)} />}
      {open === 'return' && <ReturnForm preset={{ clientId: id }} onClose={() => setOpen(null)} />}
      {ret && <ReturnForm ret={ret} onClose={() => setRet(null)} />}
      {tx && <TxForm tx={tx} onClose={() => setTx(null)} />}
      {open === 'delete' && <Confirm title={`Delete ${client.name}?`} text={`This also deletes ${own.txs.length} transactions, ${own.docs.length} documents and ${own.returns.length} returns. It cannot be undone. Archive the client instead if you may need the records. SARS can ask for them for five years.`} action="Delete everything" onClose={() => setOpen(null)} onYes={async () => { await remove('clients', [id]); toast('Client deleted'); go('/clients') }} />}
    </>
  )
}

export function DocTable({ docs, limit = 10, names }: { docs: Doc[]; limit?: number; names?: Map<string, Client> }) {
  const [more, setMore] = useState(limit)
  const [gone, setGone] = useState<Doc | null>(null)
  if (!docs.length) return <p className="muted">No documents yet.</p>
  return (
    <>
      <table className="table docs"><thead><tr><th>Document</th><th>Status</th><th /></tr></thead><tbody>
        {docs.slice(0, more).map((d) => <tr key={d.id}>
          <td>{d.filePath ? <button type="button" className="link" onClick={() => openFile(d.filePath!)}>{d.title}</button> : d.title}</td>
          <td className="muted small">{names && `${names.get(d.clientId)?.name ?? ''}. `}{d.receivedOn ? `In on ${formatDate(d.receivedOn)}` : `Asked ${formatDate(d.requestedOn)}${d.dueOn ? `, needed by ${formatDate(d.dueOn)}` : ''}`}</td>
          <td className="act">{d.receivedOn ? <Button look="quiet" onClick={() => setGone(d)}>Delete</Button> : <ReceiveDoc doc={d} />}</td>
        </tr>)}
      </tbody></table>
      {docs.length > more && <Button full onClick={() => setMore(more + 30)}>Show more ({docs.length - more})</Button>}
      {gone && <Confirm title="Delete this document?" text={`${gone.title}. Its file is deleted too, unless a transaction still uses it. This cannot be undone.`} action="Delete" onClose={() => setGone(null)} onYes={() => remove('docs', [gone.id])} />}
    </>
  )
}

export function ReceiveDoc({ doc }: { doc: Doc }) {
  const [busy, run] = useAction()
  const take = (file: File | null) => run(async () => {
    const moved = await receiveDocs([doc], await fileFor(file))
    toast(moved ? `Marked as in. ${moved === 1 ? 'A return' : `${moved} returns`} can now move on.` : 'Marked as in')
  })
  return <span className="row doc-act"><FilePick busy={busy} onFile={take}>Attach</FilePick><Button busy={busy} onClick={() => take(null)}>Mark as in</Button></span>
}
