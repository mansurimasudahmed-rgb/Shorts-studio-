import { useMemo, useState } from 'react'
import { Link } from 'wouter'
import { RequestDocs, SendReminder, useClientMap } from '../components/forms'
import { Avatar, Button, Empty, PageHead } from '../components/ui'
import { chaseList, type OwingClient } from '../domain/dashboard'
import { openDocs } from '../domain/reminders'
import { useApp } from '../data/store'
import { formatDate, dateZA } from '../lib/dates'
import { DocTable, ReceiveDoc } from './ClientPage'

const LOOK = { overdue: 'pill bad', missing: 'pill warn', reminded: 'pill info', done: 'pill good' }
const days = (n: number) => (n === 0 ? 'today' : `${n} ${n === 1 ? 'day' : 'days'}`)
const state = (c: OwingClient) => (c.state === 'overdue' ? `Overdue by ${days(c.days)}` : c.state === 'reminded' ? (c.days ? `Reminded ${days(c.days)} ago` : 'Reminded today') : c.days ? `Asked ${days(c.days)} ago` : 'Asked today')

export function Reminders() {
  const { data, today } = useApp()
  const [asking, setAsking] = useState(false)
  const [queue, setQueue] = useState<string[] | null>(null)
  const names = useClientMap()
  const list = useMemo(() => chaseList(data, today).filter((c) => c.state !== 'done'), [data, today])
  const collected = useMemo(() => data.docs.filter((d) => d.receivedOn).sort((a, b) => b.receivedOn!.localeCompare(a.receivedOn!) || a.id.localeCompare(b.id)).slice(0, 60), [data.docs])
  const last = useMemo(() => new Map([...data.reminders].sort((a, b) => a.sentAt.localeCompare(b.sentAt)).map((r) => [r.clientId, dateZA(new Date(r.sentAt))])), [data.reminders])
  return (
    <>
      <PageHead title="AI Doc Reminders" text={list.length ? `${list.length} ${list.length === 1 ? 'client owes' : 'clients owe'} documents` : 'No client owes documents'}>
        {list.length > 1 && <Button icon="wand" onClick={() => setQueue(list.map((c) => c.client.id))}>Remind all, one by one</Button>}
        <Button look="dark" onClick={() => setAsking(true)}>Request docs</Button>
      </PageHead>
      <div className="stack">
        {list.length ? list.map((c) => (
          <section className="card" key={c.client.id}>
            <div className="row between stackable">
              <div className="row grow"><Avatar name={c.client.name} /><div><h2 style={{ fontSize: 17 }}><Link className="link" href={`/clients/${c.client.id}`}>{c.client.name}</Link></h2><span className={LOOK[c.state]}>{state(c)}</span></div></div>
              <Button look="primary" onClick={() => setQueue([c.client.id])}>Write reminder</Button>
            </div>
            <table className="table docs" style={{ marginTop: 10 }}><thead className="sr"><tr><th>Document</th><th>Needed by</th><th /></tr></thead><tbody>
              {openDocs(data, c.client.id).map((d) => <tr key={d.id}><td>{d.title}</td><td className="muted small">{d.dueOn ? `Needed by ${formatDate(d.dueOn)}` : `Asked ${formatDate(d.requestedOn)}`}</td><td className="act"><ReceiveDoc doc={d} /></td></tr>)}
            </tbody></table>
            {last.has(c.client.id) && <p className="muted small">Last reminder: {formatDate(last.get(c.client.id))}</p>}
          </section>
        )) : <section className="card"><Empty title="All documents are in" text="Ask a client for something and it is followed here."><Button look="primary" onClick={() => setAsking(true)}>Request docs</Button></Empty></section>}
        <section className="card"><div className="card-head"><h2>Latest documents in</h2></div><DocTable docs={collected} names={names} /></section>
      </div>
      {asking && <RequestDocs onClose={() => setAsking(false)} />}
      {queue && <SendReminder clientIds={queue} onClose={() => setQueue(null)} />}
    </>
  )
}
