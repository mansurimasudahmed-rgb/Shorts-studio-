import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'wouter'
import { ClientSelect, useClientMap } from '../components/forms'
import { Button, Empty, PageHead, useAction } from '../components/ui'
import { defaultVat } from '../domain/books'
import { categoriesFor, categoryInfo, suggestByRule } from '../domain/categories'
import type { CategorySource, Tx } from '../domain/types'
import { aiReady, categorize } from '../data/ai'
import { save, setPending, toast, useApp, type Pending } from '../data/store'
import { formatDate } from '../lib/dates'
import { formatMoney, moneyInput } from '../lib/money'
import { VAT_RATE } from '../tax/rates'

/** VAT printed on a receipt is kept. Otherwise the category brings its usual VAT. */
function sorted(t: Tx, category: string, source: CategorySource, confidence: number | null, vatRegistered: boolean): Tx {
  const vat = t.source === 'receipt' ? {} : defaultVat({ vatRegistered }, category, t.amount, VAT_RATE)
  return { ...t, ...vat, category, categorySource: source, confidence }
}

export function Categorizer() {
  const { data, pending, profile, guest } = useApp()
  const names = useClientMap()
  const [params, setParams] = useSearchParams()
  const client = params.get('client') ?? ''
  const [ai, setAi] = useState<boolean | null>(null)
  const [progress, setProgress] = useState<[number, number] | null>(null)
  const [busy, run] = useAction()
  const [more, setMore] = useState(40)
  useEffect(() => { let on = true; aiReady().then((x) => { if (on) setAi(x) }); return () => { on = false } }, [])
  const list = useMemo(() => data.txs.filter((t) => !t.category && (!client || t.clientId === client) && !names.get(t.clientId)?.archived).sort((a, b) => Number(!!pending[b.id]) - Number(!!pending[a.id]) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id)), [data.txs, client, names, pending])
  const least = profile?.settings.aiThreshold ?? 80
  const registered = (t: Tx) => !!names.get(t.clientId)?.vatRegistered

  const sortAll = (by: 'ai' | 'rule') => run(async () => {
    let done = 0
    let asked = 0
    const todo = [...list]
    try {
      for (let i = 0; i < todo.length; i += 40) {
        const batch = todo.slice(i, i + 40)
        setProgress([i, todo.length])
        const found = by === 'ai'
          ? await categorize(batch.map((t) => ({ id: t.id, description: t.description, type: t.type, rand: moneyInput(t.amount) })))
          : batch.flatMap((t) => { const s = suggestByRule(t.description, t.type); return s ? [{ id: t.id, ...s }] : [] })
        const sure: Tx[] = []
        const unsure: Record<string, Pending> = {}
        for (const f of found) {
          const t = batch.find((x) => x.id === f.id)
          // The type has to match, whatever the suggestion says.
          if (!t || categoryInfo(f.category)?.type !== t.type) continue
          if (f.confidence >= least) sure.push(sorted(t, f.category, by, f.confidence, registered(t)))
          else unsure[t.id] = { category: f.category, confidence: f.confidence, source: by }
        }
        await save('txs', sure)
        setPending(unsure, sure.map((t) => t.id))
        done += sure.length
        asked += Object.keys(unsure).length
      }
      toast(done || asked ? `${done} sorted. ${asked ? `${asked} need your eye.` : ''}` : 'Nothing could be sorted automatically. Please choose the categories.')
    } finally { setProgress(null) }
  })
  const choose = (t: Tx, category: string, p?: Pending) => run(async () => {
    const accepted = p?.category === category
    await save('txs', [sorted(t, category, accepted ? p.source : 'manual', accepted ? p.confidence : null, registered(t))])
    setPending({}, [t.id])
  })

  return (
    <>
      <PageHead title="AI Categorizer" text={list.length ? `${list.length} ${list.length === 1 ? 'transaction needs' : 'transactions need'} a category` : 'Everything is sorted'}>
        {list.length > 0 && <Button look={ai ? undefined : 'primary'} busy={busy && !ai} disabled={busy} onClick={() => sortAll('rule')}>Sort by keywords</Button>}
        {list.length > 0 && ai && <Button look="primary" icon="wand" busy={busy} onClick={() => sortAll('ai')}>Sort with AI</Button>}
      </PageHead>
      <section className="card stack">
        {ai === false && list.length > 0 && <p className="note plain">{guest ? 'Sorting with AI needs a login.' : 'AI is not switched on yet.'} Sorting by keywords works without it, for well-known shops and words.</p>}
        <div className="filters"><ClientSelect value={client} onChange={(v) => { setMore(40); setParams(v ? { client: v } : {}, { replace: true }) }} blank="All clients" /></div>
        {progress && <div role="status"><p className="small" style={{ marginBottom: 6 }}>Sorting {progress[0]} of {progress[1]}…</p><div className="progress"><i style={{ width: `${(progress[0] / progress[1]) * 100}%` }} /></div></div>}
        {list.length ? <>
          <p className="muted small">Suggestions that are at least {least}% sure are saved for you. The rest wait here for your answer.</p>
          <table className="table">
            <thead><tr><th>Description</th><th>Client</th><th>Date</th><th className="n">Amount</th><th>Category</th></tr></thead>
            <tbody>{list.slice(0, more).map((t) => {
              const p = pending[t.id]
              return (
                <tr key={t.id}>
                  <td><b style={{ fontWeight: 600 }}>{t.description}</b></td>
                  <td className="muted small">{names.get(t.clientId)?.name}</td>
                  <td className="muted small">{formatDate(t.date)}</td>
                  <td className={t.type === 'income' ? 'n in' : 'n'}>{formatMoney(t.type === 'income' ? t.amount : -t.amount)}</td>
                  <td><span className="row wrap">
                    {p && <Button disabled={busy} onClick={() => choose(t, p.category, p)} title="Accept this suggestion">{p.category}? <span className="muted">{p.confidence}%</span></Button>}
                    <select className="input" style={{ width: 190 }} aria-label={`Category for ${t.description}`} disabled={busy} value="" onChange={(e) => choose(t, e.target.value, p)}><option value="" disabled>{p ? 'Choose another' : 'Choose'}</option>{categoriesFor(t.type).map((c) => <option key={c.name}>{c.name}</option>)}</select>
                  </span></td>
                </tr>
              )
            })}</tbody>
          </table>
          {list.length > more && <Button full onClick={() => setMore(more + 100)}>Show more ({list.length - more})</Button>}
        </> : <Empty title="Everything is sorted" text="New bank lines show up here after an import."><Link className="btn" href="/bookkeeping">Go to bookkeeping</Link></Empty>}
      </section>
    </>
  )
}
