import { formatMoney } from '../lib/money'
import type { Step } from '../tax/types'

/** The working, line by line, so an accountant can check it by hand. */
export const Steps = ({ steps }: { steps: Step[] }) => (
  <table className="steps"><tbody>{steps.map((s, i) => <tr key={i} className={s.kind === 'total' ? 'total' : undefined}><td>{s.label}{s.note && <small>{s.note}</small>}</td><td>{s.amount === undefined ? '' : formatMoney(s.amount)}</td></tr>)}</tbody></table>
)
