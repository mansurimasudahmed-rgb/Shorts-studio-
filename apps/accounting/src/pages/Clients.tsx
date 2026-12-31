import { useMemo, useState } from 'react'
import { Link, useLocation } from 'wouter'
import { ClientForm, kindOptions, useClients } from '../components/forms'
import { Avatar, Button, Check, Empty, PageHead, SelectField, TextField } from '../components/ui'
import { chaseList } from '../domain/dashboard'
import { kindLabels } from '../domain/types'
import { useApp } from '../data/store'
import { download, toCsv } from '../lib/csv'
import { chaseText } from './Dashboard'

export function Clients() {
  const { data, today } = useApp()
  const everyone = useClients(true)
  const [text, setText] = useState('')
  const [kind, setKind] = useState('')
  const [archived, setArchived] = useState(false)
  const [adding, setAdding] = useState(false)
  const [, go] = useLocation()
  const chase = useMemo(() => new Map(chaseList(data, today).map((c) => [c.client.id, c])), [data, today])
  const openReturns = useMemo(() => {
    const m = new Map<string, number>()
    for (const r of data.returns) if (r.status !== 'filed') m.set(r.clientId, (m.get(r.clientId) ?? 0) + 1)
    return m
  }, [data.returns])
  const q = text.trim().toLowerCase()
  const list = everyone.filter((c) => (archived || !c.archived) && (!kind || c.kind === kind) && (!q || [c.name, c.contact, c.email, c.phone, c.taxNumber, c.vatNumber].some((v) => v.toLowerCase().includes(q))))
  const exportAll = () => download(`clients-${today}.csv`, toCsv([
    ['Name', 'Type', 'Contact', 'Email', 'Phone', 'Income tax number', 'VAT registered', 'VAT number', 'Year ends in month', 'Archived', 'Notes'],
    ...list.map((c) => [c.name, kindLabels[c.kind], c.contact, c.email, c.phone, c.taxNumber, c.vatRegistered ? 'Yes' : 'No', c.vatNumber, c.yearEnd, c.archived ? 'Yes' : 'No', c.notes]),
  ]))
  return (
    <>
      <PageHead title="Clients" text={`${everyone.filter((c) => !c.archived).length} active`}>
        <Button icon="download" onClick={exportAll} disabled={!list.length}>Export</Button>
        <Button look="primary" icon="plus" onClick={() => setAdding(true)}>Add client</Button>
      </PageHead>
      <section className="card stack">
        <div className="filters">
          <TextField label="Search" value={text} onChange={setText} placeholder="Name, contact or tax number" />
          <SelectField label="Type" value={kind} onChange={setKind} blank="All types" options={kindOptions} />
          {everyone.some((c) => c.archived) && <Check label="Show archived" checked={archived} onChange={setArchived} />}
        </div>
        {list.length ? (
          <table className="table">
            <thead><tr><th>Client</th><th>Type</th><th>Documents</th><th className="n">Open returns</th></tr></thead>
            <tbody>
              {list.map((c) => {
                const docs = chase.get(c.id)
                return (
                  <tr key={c.id}>
                    <td><span className="row"><Avatar name={c.name} /><span><Link className="link" href={`/clients/${c.id}`}>{c.name}</Link><small className="muted" style={{ display: 'block' }}>{c.contact}</small></span></span></td>
                    <td className="muted small">{kindLabels[c.kind]}{c.archived && ' (archived)'}</td>
                    <td>{docs && docs.state !== 'done' ? <span className={docs.state === 'overdue' ? 'pill bad' : 'pill warn'}>{chaseText(docs)}</span> : <span className="muted small">Nothing owed</span>}</td>
                    <td className="n" data-l="Open returns">{openReturns.get(c.id) ?? 0}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        ) : everyone.length ? <Empty title="No client matches" text="Try a different search." /> : <Empty title="No clients yet" text="Add a client to start their books."><Button look="primary" icon="plus" onClick={() => setAdding(true)}>Add client</Button></Empty>}
      </section>
      {adding && <ClientForm onClose={() => setAdding(false)} onSaved={(c) => go(`/clients/${c.id}`)} />}
    </>
  )
}
