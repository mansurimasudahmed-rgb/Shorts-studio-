import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'wouter'
import { ClientSelect, newId, QuickBooks, TxForm, useClientMap } from '../components/forms'
import { Button, Empty, Icon, MoneyField, moneyOr0, PageHead, SelectField, TextField, useAction } from '../components/ui'
import { checkReceipt, findDuplicate } from '../domain/books'
import { categoriesFor, categoryInfo, suggestByRule } from '../domain/categories'
import { emptyReceipt, fromAi, type ReceiptForm } from '../domain/readReceipt'
import type { Doc, Tx } from '../domain/types'
import { aiReady, readReceipt } from '../data/ai'
import { openFile, save, toast, uploadFile, useApp } from '../data/store'
import { formatDate } from '../lib/dates'
import { FILE_TYPES, prepareFile, toBase64, type ReadyFile } from '../lib/image'
import { formatMoney, parseMoney } from '../lib/money'
import { vatInside } from '../tax/engine'
import { VAT_RATE } from '../tax/rates'
import { Paper } from './Dashboard'

/** The receipt from the design. Its items really do not add up to its total. */
const SAMPLE: ReceiptForm = { supplier: 'Metro Office Supply', vatNumber: '', date: '', total: '11750.00', vat: '', items: [{ label: 'A4 paper x5', amount: '3250.00' }, { label: 'Toner', amount: '7400.00' }], category: 'Office supplies', confidence: 98 }

export function Receipts() {
  const { data, today, guest } = useApp()
  const [params] = useSearchParams()
  const names = useClientMap()
  const [client, setClient] = useState(params.get('client') ?? '')
  const [file, setFile] = useState<ReadyFile | null>(null)
  const [form, setForm] = useState<ReceiptForm | null>(null)
  const [ai, setAi] = useState<boolean | null>(null)
  const [reading, read] = useAction()
  const [over, setOver] = useState(false)
  const [quickBooks, setQuickBooks] = useState(false)
  const [editing, setEditing] = useState<Tx | null>(null)
  useEffect(() => { let on = true; aiReady().then((x) => { if (on) setAi(x) }); return () => { on = false } }, [])

  const take = (f: File) => read(async () => {
    const ready = await prepareFile(f)
    setFile(ready)
    setForm(null)
    if (!(await aiReady())) {
      setForm(emptyReceipt(today))
      return
    }
    try {
      setForm(fromAi(await readReceipt(ready.mediaType, await toBase64(ready.blob))))
    } catch (e) {
      // The photo is kept, so the person can carry on by typing.
      setForm(emptyReceipt(today))
      throw e
    }
  })
  const clear = () => { setFile(null); setForm(null) }
  const recent = useMemo(() => data.txs.filter((t) => t.source === 'receipt').sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 12), [data.txs])

  return (
    <>
      <PageHead title="AI Receipt Reader" text="Add a photo, check what was read, then save it to the books"><Button onClick={() => setQuickBooks(true)}>Sync to QuickBooks</Button></PageHead>
      <div className="split">
        <section className="card stack">
          {ai === false && <p className="note plain">{guest ? 'AI reading needs a login. You can still try the example receipt, or type one in.' : 'AI is not switched on yet. You can attach the photo and type the details in.'}</p>}
          <label className={over ? 'drop over' : 'drop'} onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) take(f) }}>
            {reading ? <><span className="spinner" /><b>Reading the receipt…</b></> : <><Icon of="upload" size={26} color="#7c3aed" /><b>{file ? 'Choose another receipt' : 'Take or choose a photo'}</b><span className="muted small">JPG, PNG or PDF</span></>}
            <input className="sr" type="file" accept={FILE_TYPES} disabled={reading} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) take(f) }} />
          </label>
          {!form && !reading && <div className="row wrap"><Button onClick={() => { setFile(null); setForm(emptyReceipt(today)) }}>Type it in</Button>{(guest || !ai) && <Button look="quiet" icon="wand" onClick={() => { setFile(null); setForm({ ...SAMPLE, date: today }) }}>Try the example receipt</Button>}</div>}
          {file && <Preview file={file} />}
          {form && !file && form.items.length > 0 && <Paper tx={{ description: form.supplier || 'Receipt', date: form.date || today, items: form.items.map((i) => ({ label: i.label, amount: moneyOr0(i.amount) ?? 0 })), amount: moneyOr0(form.total) ?? 0, vat: 0 }} />}
        </section>
        <section className="card stack">
          {form ? <Confirming key={file?.name ?? form.supplier} form={form} setForm={setForm} file={file} client={client} setClient={setClient} onSaved={clear} onCancel={clear} /> : <Empty title={reading ? 'Reading…' : 'Nothing to check yet'} text="What was read appears here. Nothing is saved until you say so." />}
        </section>
      </div>
      <section className="card" style={{ marginTop: 20 }}>
        <div className="card-head"><h2>Latest receipts</h2></div>
        {recent.length ? <table className="table"><thead><tr><th>Shop</th><th>Client</th><th>Date</th><th>Category</th><th className="n">Amount</th><th /></tr></thead><tbody>
          {recent.map((t) => <tr key={t.id}><td><button type="button" className="link" onClick={() => setEditing(t)}>{t.description}</button></td><td className="muted small">{names.get(t.clientId)?.name}</td><td className="muted small">{formatDate(t.date)}</td><td className="small">{t.category ?? 'Not sorted yet'}{t.confidence !== null && <span className="in"> {t.confidence}%</span>}</td><td className="n">{formatMoney(t.amount)}</td><td className="act">{t.filePath && <Button look="quiet" onClick={() => openFile(t.filePath!)}>Photo</Button>}</td></tr>)}
        </tbody></table> : <p className="muted">Saved receipts show up here.</p>}
      </section>
      {quickBooks && <QuickBooks clientId={client} onClose={() => setQuickBooks(false)} />}
      {editing && <TxForm tx={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function Preview({ file }: { file: ReadyFile }) {
  const [url, setUrl] = useState('')
  useEffect(() => { const u = URL.createObjectURL(file.blob); setUrl(u); return () => URL.revokeObjectURL(u) }, [file])
  if (file.mediaType === 'application/pdf') return <p className="note plain"><b>{file.name}</b> is attached.</p>
  return url ? <img className="preview" src={url} alt="The receipt you chose" /> : null
}

function Confirming({ form, setForm, file, client, setClient, onSaved, onCancel }: { form: ReceiptForm; setForm: (f: ReceiptForm) => void; file: ReadyFile | null; client: string; setClient: (v: string) => void; onSaved: () => void; onCancel: () => void }) {
  const { data, today, profile } = useApp()
  const who = useClientMap().get(client)
  const [ids] = useState(() => ({ tx: newId(), doc: newId() }))
  const [stored, setStored] = useState<string | null>(null)
  const [tried, setTried] = useState(false)
  const [busy, run] = useAction()
  const [read] = useState(form)
  const set = <K extends keyof ReceiptForm>(k: K) => (v: ReceiptForm[K]) => setForm({ ...form, [k]: v })
  const total = form.total.trim() ? parseMoney(form.total) : null
  const vat = moneyOr0(form.vat)
  const items = form.items.map((i) => ({ label: i.label, amount: moneyOr0(i.amount) }))
  const issues = checkReceipt({ supplier: form.supplier, vatNumber: form.vatNumber, date: form.date || null, total, vat: vat ?? 0, items: items.every((i) => i.amount !== null) ? items.map((i) => ({ label: i.label, amount: i.amount! })) : [] }, today, VAT_RATE, formatMoney)
  const twin = client && total && form.date ? findDuplicate(data, { clientId: client, date: form.date, amount: total, type: 'expense' }) : undefined
  // A low-confidence category is left for the accountant to choose.
  const unsure = form.confidence !== null && form.confidence < (profile?.settings.aiThreshold ?? 80)
  const suggestion = form.category || !form.supplier ? null : suggestByRule(form.supplier, 'expense')
  const stop = issues.some((i) => i.level === 'stop') || !client || vat === null || (total !== null && vat !== null && Math.abs(vat) > Math.abs(total)) || (total !== null && total < 0 && (vat ?? 0) > 0)
  const claims = !!who?.vatRegistered && !!vat && categoryInfo(form.category)?.vat !== 'none'

  const submit = () => {
    setTried(true)
    if (stop || total === null || vat === null) return
    run(async () => {
      let path = stored
      if (file && !path) { path = await uploadFile(file.blob, file.extension); setStored(path) }
      const fromAiNow = form.category !== '' && form.category === read.category && form.confidence !== null
      const tx: Tx = {
        id: ids.tx, clientId: client, date: form.date, description: form.supplier.trim(), type: 'expense', amount: total, vat: claims ? vat : 0, treatment: claims ? 'standard' : 'none', category: form.category || null,
        categorySource: form.category ? (fromAiNow ? 'ai' : 'manual') : null, confidence: fromAiNow ? form.confidence : null, source: 'receipt', items: items.length ? items.map((i) => ({ label: i.label, amount: i.amount ?? 0 })) : null, filePath: path, createdAt: new Date().toISOString(),
      }
      const doc: Doc = { id: ids.doc, clientId: client, title: `Receipt: ${tx.description}`.slice(0, 200), requestedOn: today, dueOn: null, receivedOn: today, filePath: path }
      await save('txs', [tx])
      await save('docs', [doc])
      toast('Receipt saved to the books')
      onSaved()
    })
  }
  const setItem = (n: number, patch: Partial<ReceiptForm['items'][number]>) => set('items')(form.items.map((x, i) => (i === n ? { ...x, ...patch } : x)))
  return (
    <form className="stack" noValidate onSubmit={(e) => { e.preventDefault(); submit() }}>
      <h2>Check and save</h2>
      {issues.filter((i) => i.level === 'check' || tried).length > 0 && <div className="note warn" role="alert"><ul>{issues.filter((i) => i.level === 'check' || tried).map((i) => <li key={i.text}>{i.text}</li>)}</ul></div>}
      {twin && <p className="note bad">This may be saved already: {twin.description}, {formatMoney(twin.amount)} on {formatDate(twin.date)}.</p>}
      <ClientSelect value={client} onChange={setClient} error={tried && !client ? 'Choose a client.' : null} />
      <div className="grid-2">
        <TextField label="Shop" value={form.supplier} onChange={set('supplier')} />
        <TextField label="Date" type="date" value={form.date} onChange={set('date')} />
        <MoneyField label="Total paid" value={form.total} onChange={set('total')} />
        <MoneyField label="VAT on the receipt" value={form.vat} onChange={set('vat')} hint={total && !form.vat ? `If the full amount has VAT, it is ${formatMoney(vatInside(total, VAT_RATE))}.` : 'Leave empty if none is shown.'} error={vat !== null && total !== null && Math.abs(vat) > Math.abs(total) ? 'VAT is more than the total.' : null} />
        <TextField label="Supplier VAT number" value={form.vatNumber} onChange={set('vatNumber')} inputMode="numeric" maxLength={20} />
        <SelectField label="Category" value={form.category} onChange={(v) => setForm({ ...form, category: v, confidence: v === read.category ? read.confidence : null })} blank="Not sorted yet" options={categoriesFor('expense').map((c) => [c.name, c.name] as const)}
          hint={form.confidence !== null ? (unsure ? <b style={{ color: 'var(--amber)' }}>Only {form.confidence}% sure. Please check.</b> : `${form.confidence}% sure`) : suggestion ? <button type="button" className="link small" onClick={() => set('category')(suggestion.category)}>Use {suggestion.category}?</button> : undefined} />
      </div>
      {form.items.length > 0 && <fieldset><legend className="small"><b>Items</b></legend><div className="stack gap-s" style={{ marginTop: 6 }}>{form.items.map((i, n) => <div key={n} className="row" style={{ alignItems: 'flex-start' }}><div className="grow"><input className="input" aria-label={`Item ${n + 1}`} value={i.label} maxLength={120} onChange={(e) => setItem(n, { label: e.target.value })} /></div><div className="money" style={{ width: 140 }}><input className="input" aria-label={`Amount of item ${n + 1}`} inputMode="decimal" value={i.amount} aria-invalid={moneyOr0(i.amount) === null} onChange={(e) => setItem(n, { amount: e.target.value })} /></div><button type="button" className="icon-btn bare" aria-label={`Remove item ${n + 1}`} onClick={() => set('items')(form.items.filter((_, x) => x !== n))}><Icon of="close" size={14} /></button></div>)}</div></fieldset>}
      {who && !!vat && !claims && <p className="note plain">{who.vatRegistered ? 'VAT cannot be claimed in this category, so the full amount counts as the expense.' : `${who.name} is not registered for VAT, so the full amount counts as the expense.`}</p>}
      <div className="row wrap"><Button look="primary" type="submit" busy={busy}>Save to books</Button><Button onClick={onCancel}>Cancel</Button></div>
    </form>
  )
}
