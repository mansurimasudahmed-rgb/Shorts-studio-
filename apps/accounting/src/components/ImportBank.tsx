import { useMemo, useState } from 'react'
import { detectColumns, readBank, type BankColumns } from '../domain/importBank'
import type { Tx } from '../domain/types'
import { save, toast, useApp } from '../data/store'
import { parseCsv } from '../lib/csv'
import { formatDate } from '../lib/dates'
import { formatMoney } from '../lib/money'
import { ClientSelect, newId } from './forms'
import { Button, Dialog, Icon, SelectField, useAction, type Option } from './ui'

export function ImportBank({ clientId, onClose, onDone }: { clientId: string; onClose: () => void; onDone: (clientId: string) => void }) {
  const txs = useApp((s) => s.data.txs)
  const [client, setClient] = useState(clientId)
  const [file, setFile] = useState('')
  const [rows, setRows] = useState<string[][]>([])
  const [columns, setColumns] = useState<BankColumns | null>(null)
  const [withCopies, setWithCopies] = useState(false)
  // One id per line, kept for retries, so a dropped connection never makes copies.
  const [ids] = useState(() => new Map<number, string>())
  const [busy, run] = useAction()

  const read = async (f: File) => {
    const text = await f.text()
    const next = parseCsv(text)
    if (/^(%PDF|PK)/.test(text) || !next.length) return toast('That is not a CSV file. In your bank, choose download as CSV.', true)
    ids.clear()
    setFile(f.name)
    setRows(next)
    setColumns(detectColumns(next))
  }
  const width = Math.max(0, ...rows.slice(0, 50).map((r) => r.length))
  const guess: BankColumns = columns ?? { header: -1, date: -1, description: -1, amount: -1, moneyOut: -1, moneyIn: -1 }
  const ready = guess.date >= 0 && guess.description >= 0 && (guess.amount >= 0 || (guess.moneyIn >= 0 && guess.moneyOut >= 0))
  const result = useMemo(() => (ready ? readBank(rows, guess, txs.filter((t) => t.clientId === client)) : null), [rows, columns, txs, client, ready])
  const lines = result?.lines.filter((l) => withCopies || !l.duplicate) ?? []
  const copies = result ? result.lines.filter((l) => l.duplicate).length : 0
  const heading = (i: number) => (guess.header >= 0 && rows[guess.header]?.[i]) || `Column ${i + 1}: ${(rows[Math.max(0, guess.header + 1)]?.[i] ?? '').slice(0, 24)}`
  const options: Option[] = Array.from({ length: width }, (_, i) => [String(i), heading(i)] as const)
  const column = (label: string, key: 'date' | 'description' | 'amount' | 'moneyOut' | 'moneyIn', blank: string) => (
    <SelectField label={label} value={guess[key] < 0 ? '' : String(guess[key])} blank={blank} options={options} onChange={(v) => setColumns({ ...guess, [key]: v === '' ? -1 : Number(v), ...(key === 'amount' && v !== '' ? { moneyIn: -1, moneyOut: -1 } : key.startsWith('money') && v !== '' ? { amount: -1 } : {}) })} />
  )
  const submit = () => run(async () => {
    const now = new Date().toISOString()
    const add = lines.map((l): Tx => {
      if (!ids.has(l.line)) ids.set(l.line, newId())
      return { id: ids.get(l.line)!, clientId: client, date: l.date, description: l.description, type: l.amount < 0 ? 'expense' : 'income', amount: Math.abs(l.amount), vat: 0, treatment: 'none', category: null, categorySource: null, confidence: null, source: 'import', items: null, filePath: null, createdAt: now }
    })
    await save('txs', add)
    toast(`${add.length} transactions added`)
    onDone(client)
  })

  return (
    <Dialog wide title="Import bank statement" onClose={onClose} footer={<><Button onClick={onClose}>Cancel</Button><Button look="primary" busy={busy} disabled={!client || !lines.length} onClick={submit}>{lines.length ? `Add ${lines.length} transactions` : 'Add transactions'}</Button></>}>
      <div className="stack">
        <ClientSelect value={client} onChange={setClient} />
        <label className="drop"><Icon of="upload" size={24} color="#7c3aed" /><b>{file || 'Choose a CSV file from the bank'}</b><span className="muted small">{file ? 'Tap to choose another file' : 'FNB, Standard Bank, Absa, Nedbank, Capitec and others'}</span><input className="sr" type="file" accept=".csv,text/csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) read(f).catch(() => toast('That file could not be read.', true)) }} /></label>
        {rows.length > 0 && <>
          {!ready && <p className="note warn">Tell the app which column is which.</p>}
          <details open={!ready || undefined}><summary>Columns</summary><div className="grid-2" style={{ marginTop: 12 }}>
            {column('Date', 'date', 'Choose')}{column('Description', 'description', 'Choose')}{column('Amount (minus is money out)', 'amount', 'Not in this file')}{column('Money out', 'moneyOut', 'Not in this file')}{column('Money in', 'moneyIn', 'Not in this file')}
          </div></details>
          {result && <>
            {result.problems.length > 0 && <div className="note warn"><b>{result.problems.length} {result.problems.length === 1 ? 'line was' : 'lines were'} left out.</b><ul className="small" style={{ marginTop: 6 }}>{result.problems.slice(0, 8).map((p) => <li key={p.line}>Line {p.line}: {p.reason}. <span className="muted">{p.text}</span></li>)}{result.problems.length > 8 && <li>And {result.problems.length - 8} more.</li>}</ul></div>}
            {copies > 0 && <div className="note plain row wrap between"><span>{copies} already in the books {withCopies ? 'will be added again.' : 'will be skipped.'}</span><Button onClick={() => setWithCopies(!withCopies)}>{withCopies ? 'Skip them' : 'Add them anyway'}</Button></div>}
            {lines.length > 0 && <table className="table"><thead><tr><th>Description</th><th>Date</th><th className="n">Amount</th></tr></thead><tbody>
              {lines.slice(0, 6).map((l) => <tr key={l.line}><td>{l.description}</td><td className="muted small">{formatDate(l.date)}</td><td className={l.amount > 0 ? 'n in' : 'n'}>{formatMoney(l.amount)}</td></tr>)}
            </tbody></table>}
            <p className="muted small">{lines.length > 6 && `And ${lines.length - 6} more. `}Money in {formatMoney(lines.reduce((t, l) => t + Math.max(0, l.amount), 0))}, money out {formatMoney(lines.reduce((t, l) => t - Math.min(0, l.amount), 0))}. Check these against the statement.</p>
          </>}
        </>}
      </div>
    </Dialog>
  )
}
