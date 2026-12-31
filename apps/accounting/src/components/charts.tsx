import type { MonthCount } from '../domain/dashboard'
import { formatPercent } from '../lib/money'
import { monthLong, monthShort } from '../lib/dates'

const n = new Intl.NumberFormat('en-US')
export const count = (v: number) => n.format(v)

export function DocBars({ months, now }: { months: MonthCount[]; now: string }) {
  const top = Math.max(1, ...months.map((m) => m.value)) * 1.08
  return (
    <ul className="bars" aria-label="Documents collected per month">
      {months.map(({ month, value }) => (
        <li key={month} tabIndex={0} className={month === now ? 'now' : undefined} aria-label={`${monthLong(month)} ${month.slice(0, 4)}: ${count(value)}`}>
          <div className="track"><div className="fill" style={{ height: `${(value / top) * 100}%` }}><span className="tip num">{count(value)}</span></div></div>
          <span className="name">{monthShort(month)}</span>
        </li>
      ))}
    </ul>
  )
}

export function Ring({ share }: { share: number }) {
  const around = 2 * Math.PI * 25.5
  return (
    <svg width="58" height="58" viewBox="0 0 58 58" role="img" aria-label={`${formatPercent(share)} of transactions`}>
      <circle cx="29" cy="29" r="25.5" fill="none" stroke="#fff" strokeOpacity=".7" strokeWidth="6" />
      {share > 0 && <circle cx="29" cy="29" r="25.5" fill="none" stroke="#13966e" strokeWidth="6" strokeLinecap="round" strokeDasharray={`${(around * share) / 10_000} ${around}`} transform="rotate(-90 29 29)" />}
    </svg>
  )
}

export function MiniBars({ months }: { months: MonthCount[] }) {
  const top = Math.max(1, ...months.map((m) => m.value))
  return (
    <svg viewBox="0 0 92 42" role="img" aria-label={`Returns made ready per month: ${months.map((m) => `${monthShort(m.month)} ${m.value}`).join(', ')}`}>
      {months.map((m, i) => {
        const h = m.value ? Math.max(4, (m.value / top) * 42) : 2
        return <rect key={m.month} x={i * 14} y={42 - h} width="8" height={h} rx="3" fill={i === months.length - 1 ? '#e85917' : '#f3a37b'}><title>{`${monthLong(m.month)}: ${m.value}`}</title></rect>
      })}
    </svg>
  )
}

export function Spark({ months }: { months: MonthCount[] }) {
  const top = Math.max(...months.map((m) => m.value)) || 1
  const points = months.map((m, i) => `${3 + (i * 98) / Math.max(1, months.length - 1)},${39 - (m.value / top) * 36}`).join(' ')
  return <svg viewBox="0 0 104 42" role="img" aria-label="Hours saved, adding up over the last 12 months"><polyline points={points} fill="none" stroke="#3962b2" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
}

export function Gauge({ share, label }: { share: number; label: string }) {
  const length = Math.PI * 86
  return (
    <div className="gauge">
      <svg viewBox="0 0 200 116" aria-hidden="true">
        <path d="M14 100a86 86 0 0 1 172 0" fill="none" stroke="#f1f2f6" strokeWidth="21" strokeLinecap="round" />
        {share > 0 && <path d="M14 100a86 86 0 0 1 172 0" fill="none" stroke="#7c3aed" strokeWidth="21" strokeLinecap="round" strokeDasharray={`${(length * share) / 10_000} ${length * 2}`} />}
      </svg>
      <div><strong>{Math.floor(share / 100)}%</strong><p className="sub">{label}</p></div>
    </div>
  )
}
