import { useMemo, useState, type ReactNode } from 'react'
import { profitFor } from '../domain/books'
import { categoryInfo } from '../domain/categories'
import { endsInYear, financialYear } from '../domain/returns'
import type { Client, ReturnType, TaxReturn } from '../domain/types'
import { useApp } from '../data/store'
import { formatDate, taxYearOf } from '../lib/dates'
import { formatMoney, formatPercent, moneyInput, type Cents } from '../lib/money'
import {
  businessTax, emptyPersonal, monthlyPayroll, personalTax, provisional, taxThreshold, turnoverTax, underestimatePenalty, vatInside, vatOnTop, vatRegistration, type BusinessKind, type ProvisionalInput,
} from '../tax/engine'
import { hasRates, LATEST, RATES, ratesFor, SARS_CHECKED } from '../tax/rates'
import type { AgeGroup, Step, YearRates } from '../tax/types'
import { ageOptions, ClientSelect, newId, ReturnForm } from './forms'
import { Steps } from './Steps'
import { Button, Check, MoneyField, moneyOr0, SelectField, Tabs, TextField } from './ui'

type Kind = 'personal' | 'business' | 'turnover' | 'provisional' | 'payroll' | 'vat'
const TABS: readonly (readonly [Kind, string])[] = [['personal', 'Personal'], ['business', 'Company'], ['turnover', 'Turnover tax'], ['provisional', 'Provisional'], ['payroll', 'Payroll'], ['vat', 'VAT']]
const START: Record<Client['kind'], Kind> = { individual: 'personal', sole_prop: 'personal', company: 'business', sbc: 'business', trust: 'business', turnover: 'turnover' }

type Values = Record<string, string>
interface Result { title: string; amount: Cents; notes?: ReactNode; steps: Step[]; save?: { type: ReturnType; period: string; amount: Cents } }
interface Books { client: Client; period: string; from: string; to: string; income: Cents; profit: Cents; sales: Cents; uncategorized: number; count: number }

export function TaxCalculator({ client, setClient }: { client: string; setClient: (v: string) => void }) {
  const { data, today } = useApp()
  const who = data.clients.find((c) => c.id === client)
  const [kind, setKind] = useState<Kind>(who ? START[who.kind] : 'personal')
  const now = taxYearOf(today)
  const [year, setYear] = useState(hasRates(now) ? now : LATEST.year)
  const books = useMemo((): Books | null => {
    if (!who) return null
    const ends = endsInYear(who.yearEnd, year)
    const { from, to } = financialYear(who.yearEnd, ends)
    const p = profitFor(data, who.id, from, to)
    const sales = data.txs.filter((t) => t.clientId === who.id && t.date >= from && t.date <= to && t.type === 'income' && categoryInfo(t.category)?.name === 'Sales').reduce((s, t) => s + t.amount - t.vat, 0)
    return { client: who, period: String(ends), from, to, income: p.income, profit: p.profit, sales, uncategorized: p.uncategorized, count: p.count }
  }, [data, who, year])
  const rates = ratesFor(year)
  const Panel = PANELS[kind]
  return (
    <div className="stack">
      <Tabs label="What to work out" value={kind} onChange={setKind} options={TABS} />
      <section className="card no-print"><div className="grid-2">
        <SelectField label="Tax year" value={String(year)} onChange={(v) => setYear(Number(v))} options={RATES.map((r) => [String(r.year), `${r.year} (${kind === 'business' ? r.companyPeriod : r.personalPeriod})`] as const)} />
        <ClientSelect label="Fill in from a client's books" value={client} onChange={(v) => { setClient(v); const c = data.clients.find((x) => x.id === v); if (c && kind !== 'provisional' && kind !== 'payroll' && kind !== 'vat') setKind(START[c.kind]) }} blank="No, I will type it in" />
      </div></section>
      {now > LATEST.year && <p className="note warn">The {now} tax year has started, but its rates are not in this app yet. These results use {LATEST.year} rates.</p>}
      <Panel key={`${kind}-${year}-${client}`} rates={rates} books={books} />
      <p className="muted small">Uses SARS rates for the {rates.year} tax year, checked against SARS on {formatDate(SARS_CHECKED)}. Check the result before you file.</p>
    </div>
  )
}

function Layout({ inputs, result, bad, books }: { inputs: ReactNode; result: Result | null; bad: boolean; books: Books | null }) {
  const { data, today } = useApp()
  const [saving, setSaving] = useState<TaxReturn | null>(null)
  const saveTo = result?.save
  const open = () => {
    if (!saveTo || !books) return
    const old = data.returns.find((r) => r.clientId === books.client.id && r.type === saveTo.type && r.period === saveTo.period)
    setSaving({ ...(old ?? { id: newId(), clientId: books.client.id, type: saveTo.type, period: saveTo.period, dueOn: '', status: 'in_progress', readyOn: null, filedOn: null }), amount: saveTo.amount, workings: result!.steps })
  }
  const known = !!saving && data.returns.some((r) => r.id === saving.id)
  return (
    <div className="split">
      <section className="card stack no-print">
        {books && <p className="note plain small">From {books.client.name}, {formatDate(books.from)} to {formatDate(books.to)}: {books.count} {books.count === 1 ? 'transaction' : 'transactions'}, before VAT.{books.to > today && ' This year is not over yet, so these are the figures so far.'}{books.uncategorized > 0 && ` ${books.uncategorized} without a category, so check ${books.uncategorized === 1 ? 'it' : 'them'} first.`} Tax rules such as wear and tear are not in these figures.</p>}
        {inputs}
      </section>
      <section className="card stack" aria-live="polite">
        {bad || !result ? <p className="note warn">Fix the marked amount to see the result.</p> : <>
          <div className="answer"><span>{result.title}</span><strong className="num">{formatMoney(result.amount)}</strong>{result.notes && <span className="small">{result.notes}</span>}</div>
          <Steps steps={result.steps} />
          <div className="row wrap no-print">{books && saveTo && <Button look="primary" onClick={open}>Save to tax returns</Button>}<Button onClick={() => window.print()}>Print</Button></div>
        </>}
      </section>
      {saving && <ReturnForm key={saving.id} {...(known ? { ret: saving } : { preset: { ...saving, dueOn: saving.dueOn || undefined } })} onClose={() => setSaving(null)} />}
    </div>
  )
}

/** Holds what was typed, and only gives amounts when every box can be read. */
function useValues(start: Values) {
  const [v, setV] = useState<Values>(start)
  const set = (k: string) => (value: string) => setV((x) => ({ ...x, [k]: value }))
  const money = (k: string, label: string, hint?: string, minus = false) => <MoneyField key={k} label={label} hint={hint} value={v[k] ?? ''} onChange={set(k)} error={!minus && (moneyOr0(v[k] ?? '') ?? 0) < 0 ? 'This cannot be a minus amount.' : null} />
  const read = (...keys: string[]) => {
    const values = keys.map((k) => moneyOr0(v[k] ?? ''))
    return values.some((x) => x === null) ? null : (values as Cents[])
  }
  return { v, set, money, read }
}
const whole = (text: string, most: number) => { const n = Number(text); return text.trim() === '' ? 0 : Number.isInteger(n) && n >= 0 && n <= most ? n : null }
const fill = (n: Cents) => (n ? moneyInput(n) : '')
interface PanelProps { rates: YearRates; books: Books | null }
const members = (v: Values, set: (k: string) => (value: string) => void) => <TextField label="People on the medical scheme" hint="Count the main member. Use 0 if none." value={v.members ?? ''} onChange={set('members')} inputMode="numeric" maxLength={2} error={whole(v.members ?? '', 20) === null ? 'Use a whole number up to 20.' : null} />

function Personal({ rates, books }: PanelProps) {
  const { v, set, money, read } = useValues({ age: books?.client.age ?? 'under65', other: fill(books?.profit ?? 0), members: '', months: '12' })
  const [disability, setDisability] = useState(false)
  const m = read('salary', 'other', 'interest', 'gain', 'retirement', 'deductions', 'fees', 'costs', 'paid')
  const people = whole(v.members ?? '', 20)
  const months = whole(v.months ?? '', 12)
  const bad = !m || people === null || months === null || m.some((x, i) => i !== 1 && x < 0)
  const result = useMemo((): Result | null => {
    if (bad || !m) return null
    const r = personalTax(rates.personal, { ...emptyPersonal, age: v.age as AgeGroup, salary: m[0]!, otherIncome: m[1]!, interest: m[2]!, capitalGain: m[3]!, retirement: m[4]!, otherDeductions: m[5]!, medicalFees: m[6]!, medicalOutOfPocket: m[7]!, paid: m[8]!, medicalMembers: people!, medicalMonths: months!, disability })
    return { title: r.due < 0 ? 'Refund' : 'Still to pay', amount: Math.abs(r.due), steps: r.steps, notes: `Tax for the year ${formatMoney(r.tax)}. Average rate ${formatPercent(r.effective)}, top rate ${formatPercent(r.marginal)}.`, save: { type: 'ITR12', period: books?.period ?? String(rates.year), amount: r.due } }
  }, [v, disability, rates])
  return <Layout books={books} bad={bad} result={result} inputs={<>
    <div className="grid-2">
      <SelectField className="span-2" label="Age at the end of the tax year" hint={`No tax below ${formatMoney(taxThreshold(rates.personal, v.age as AgeGroup), { whole: true })} a year.`} value={v.age!} onChange={set('age')} options={ageOptions} />
      {money('salary', 'Salary and bonuses for the year')}{money('other', 'Other income after expenses', 'Rent, freelance or own business. A loss can be a minus.', true)}
      {money('interest', 'Interest from South African banks')}{money('gain', 'Capital gain')}
      {money('retirement', 'Retirement contributions', 'Include what the employer paid if it is in the salary.')}{money('deductions', 'Other deductions')}
      {members(v, set)}<TextField label="Months on the scheme" value={v.months ?? ''} onChange={set('months')} inputMode="numeric" maxLength={2} error={months === null ? 'Use 0 to 12.' : null} />
      {money('fees', 'Medical scheme fees paid')}{money('costs', 'Medical costs you paid yourself', 'Not paid back by the scheme.')}
      <div className="span-2">{money('paid', 'Tax already paid', 'PAYE and provisional tax for this year.')}</div>
    </div>
    <Check label="The person, partner or child has a disability as SARS defines it" checked={disability} onChange={setDisability} />
  </>} />
}

const businessKinds: readonly (readonly [BusinessKind, string])[] = [['company', 'Company'], ['sbc', 'Small business corporation'], ['trust', 'Trust']]
const businessOf = (c?: Client): BusinessKind => (c?.kind === 'sbc' || c?.kind === 'trust' ? c.kind : 'company')

function Business({ rates, books }: PanelProps) {
  const { v, set, money, read } = useValues({ kind: businessOf(books?.client), profit: fill(books?.profit ?? 0) })
  const m = read('profit', 'loss', 'paid')
  const bad = !m || m[1]! < 0 || m[2]! < 0
  const kind = v.kind as BusinessKind
  const r = bad ? null : businessTax(rates.business, { kind, profit: m[0]!, lossBroughtForward: m[1]!, paid: m[2]! })
  const tooBig = kind === 'sbc' && !!books && books.sales > rates.business.sbcTurnoverLimit
  return <Layout books={books} bad={bad} result={r && { title: r.due < 0 ? 'Refund' : 'Still to pay', amount: Math.abs(r.due), steps: r.steps, notes: <>Average rate {formatPercent(r.effective)}.{r.lossCarriedForward > 0 && ` Loss to carry to next year: ${formatMoney(r.lossCarriedForward)}.`}</>, save: { type: kind === 'trust' ? 'ITR12T' : 'ITR14', period: books?.period ?? String(rates.year), amount: r.due } }} inputs={<>
    <SelectField label="Type" value={kind} onChange={set('kind')} options={businessKinds} />
    {money('profit', 'Taxable profit before old losses', 'Use a minus for a loss. Add 80% of any capital gain.', true)}{money('loss', 'Loss from earlier years')}{money('paid', 'Provisional tax already paid')}
    {kind === 'sbc' && <p className={tooBig ? 'note warn' : 'note plain'}>{tooBig ? 'These sales are over the limit for a small business corporation, so normal company tax applies. ' : ''}To use these rates, yearly sales must be {formatMoney(rates.business.sbcTurnoverLimit, { whole: true })} or less, and SARS's rules on owners, investment income and personal services must be met.</p>}
    {kind === 'trust' && <p className="note plain">This is the rate for normal trusts. Special trusts use personal tax rates.</p>}
  </>} />
}

function Turnover({ rates, books }: PanelProps) {
  const { money, read } = useValues({ sales: fill(books?.sales ?? 0) })
  const m = read('sales', 'paid')
  const bad = !m || m.some((x) => x < 0)
  const r = bad ? null : turnoverTax(rates.business, m[0]!)
  const steps: Step[] = r ? [...r.steps, ...(m![1] ? [{ label: 'Less tax already paid', amount: -m![1]! }] : [])] : []
  const due = r ? r.tax - (m?.[1] ?? 0) : 0
  return <Layout books={books} bad={bad} result={r && (r.qualifies ? { title: due < 0 ? 'Refund' : 'Still to pay', amount: Math.abs(due), steps, notes: `Average rate ${formatPercent(r.effective)} of sales.`, save: { type: 'TT03', period: books?.period ?? String(rates.year), amount: due } } : { title: 'Turnover tax does not apply', amount: 0, steps: [], notes: `Yearly sales are over ${formatMoney(rates.business.turnoverLimit, { whole: true })}, so normal tax applies.` })} inputs={<>
    {money('sales', 'Sales for the year', 'Total sales, before any expenses.')}{money('paid', 'Tax already paid')}
  </>} />
}

function Provisional({ rates, books }: PanelProps) {
  const start = books ? (books.client.kind === 'company' || books.client.kind === 'sbc' || books.client.kind === 'trust' ? books.client.kind : 'individual') : 'individual'
  const { v, set, money, read } = useValues({ who: start, payment: '1', age: books?.client.age ?? 'under65', members: '' })
  const m = read('estimate', 'paye', 'first', 'actual', 'basic')
  const people = whole(v.members ?? '', 20)
  const bad = !m || people === null || m.some((x) => x < 0)
  const who = v.who as ProvisionalInput['who']
  const base = { who, age: v.age as AgeGroup, medicalMembers: who === 'individual' ? people ?? 0 : 0 }
  const second = v.payment === '2'
  const r = bad ? null : provisional(rates, second ? 2 : 1, { ...base, estimate: m[0]!, paye: m[1]!, firstPayment: second ? m[2]! : 0 })
  const penalty = r && second && m![3]! > 0 ? underestimatePenalty(rates, base, { estimate: m![0]!, actual: m![3]!, basicAmount: m![4]!, paidByDeadline: m![1]! + m![2]! + r.payable }) : null
  return <Layout books={null} bad={bad} result={r && { title: second ? 'Second payment' : 'First payment', amount: r.payable, steps: r.steps, notes: penalty === null ? undefined : penalty > 0 ? `If the real income is ${formatMoney(m![3]!)}, SARS can add a penalty of ${formatMoney(penalty)} for estimating too low.` : 'No penalty for estimating too low at that income.' }} inputs={<div className="grid-2">
    <SelectField label="Who" value={who} onChange={set('who')} options={[['individual', 'Person'], ...businessKinds]} />
    <SelectField label="Payment" value={v.payment!} onChange={set('payment')} options={[['1', 'First (six months in)'], ['2', 'Second (year end)']]} />
    <div className="span-2">{money('estimate', 'Estimated taxable income for the full year')}</div>
    {(who === 'company' || who === 'sbc') && <p className="note plain small span-2">For companies these rates are for {rates.companyPeriod}. Pick the tax year to match.</p>}
    {who === 'individual' && <><SelectField label="Age" value={v.age!} onChange={set('age')} options={ageOptions} />{members(v, set)}</>}
    {money('paye', second ? 'PAYE for the full year' : 'PAYE for the first six months')}
    {second && <>{money('first', 'First payment made')}{money('actual', 'Real taxable income, if known', 'Checks for a penalty.')}{money('basic', 'Income on the last SARS assessment', 'Leave out capital gains. SARS calls this the basic amount.')}</>}
  </div>} />
}

function Payroll({ rates }: PanelProps) {
  const { v, set, money, read } = useValues({ age: 'under65', members: '' })
  const [sdl, setSdl] = useState(true)
  const m = read('salary', 'bonus', 'retirement')
  const people = whole(v.members ?? '', 20)
  const bad = !m || people === null || m.some((x) => x < 0)
  const r = bad ? null : monthlyPayroll(rates.personal, rates.payroll, { age: v.age as AgeGroup, salary: m[0]!, bonus: m[1]!, retirement: m[2]!, medicalMembers: people, paysSdl: sdl })
  return <Layout books={null} bad={bad} result={r && { title: 'Take-home pay', amount: r.takeHome, steps: r.steps, notes: `PAYE ${formatMoney(r.paye)}. Total cost to the employer ${formatMoney(r.costToEmployer)}.` }} inputs={<>
    <div className="grid-2">{money('salary', 'Monthly salary before deductions')}{money('bonus', 'Bonus this month')}{money('retirement', 'Retirement contribution this month')}<SelectField label="Age" value={v.age!} onChange={set('age')} options={ageOptions} />{members(v, set)}</div>
    <Check label={`The employer pays the skills levy (yearly payroll over ${formatMoney(rates.payroll.sdlAnnualExempt, { whole: true })})`} checked={sdl} onChange={setSdl} />
    <p className="muted small">For someone paid the same every month. Car allowances and other benefits are not included. SARS's printed tables round pay into bands, so they can differ by a few rand.</p>
  </>} />
}

function Vat({ rates, books }: PanelProps) {
  const { v, set, money, read } = useValues({ way: 'inside', sales: fill(books?.sales ?? 0) })
  const m = read('amount', 'sales')
  const bad = !m || m[1]! < 0
  const inside = v.way === 'inside'
  const vat = bad ? 0 : inside ? vatInside(m[0]!, rates.vat.rate) : vatOnTop(m[0]!, rates.vat.rate)
  const reg = bad ? 'no' : vatRegistration(rates.vat, m[1]!)
  return <Layout books={null} bad={bad} result={bad ? null : { title: `VAT at ${formatPercent(rates.vat.rate)}`, amount: vat, steps: [{ label: 'Before VAT', amount: inside ? m[0]! - vat : m[0]! }, { label: 'VAT', amount: vat }, { label: 'Including VAT', amount: inside ? m[0]! : m[0]! + vat, kind: 'total' }] }} inputs={<>
    <SelectField label="The amount I have is" value={v.way!} onChange={set('way')} options={[['inside', 'Including VAT'], ['top', 'Before VAT']]} />
    {money('amount', 'Amount', undefined, true)}
    <hr style={{ width: '100%', border: 0, borderTop: '1px solid var(--line)' }} />
    {money('sales', 'Sales in any 12 months', 'Checks whether to register for VAT.')}
    {!bad && m[1]! > 0 && <p className={reg === 'must' ? 'note warn' : 'note plain'}>{reg === 'must' ? `Must register: sales are over ${formatMoney(rates.vat.compulsory, { whole: true })}.` : reg === 'may' ? `May register if they want to. It becomes compulsory above ${formatMoney(rates.vat.compulsory, { whole: true })}.` : `Sales of ${formatMoney(rates.vat.voluntary, { whole: true })} or less are below the level for normal voluntary registration.`}</p>}
  </>} />
}

const PANELS: Record<Kind, (p: PanelProps) => ReactNode> = { personal: Personal, business: Business, turnover: Turnover, provisional: Provisional, payroll: Payroll, vat: Vat }
