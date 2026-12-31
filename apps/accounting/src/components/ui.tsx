import {
  faArrowTrendDown, faArrowTrendUp, faBars, faBell, faCalculator, faCheck, faCoins, faDownload, faFileImport, faFileLines, faGear, faHourglassHalf, faHouse, faMagnifyingGlass,
  faPaperclip, faPlus, faRightFromBracket, faUpload, faUsers, faWandMagicSparkles, faXmark, type IconDefinition,
} from '@fortawesome/free-solid-svg-icons'
import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { explainError } from '../data/errors'
import { toast } from '../data/store'
import { parseMoney } from '../lib/money'
import { BRAND } from '../brand'

export const icons = {
  up: faArrowTrendUp, down: faArrowTrendDown, menu: faBars, bell: faBell, calculator: faCalculator, check: faCheck, coins: faCoins, download: faDownload, fileIn: faFileImport, file: faFileLines, gear: faGear,
  hourglass: faHourglassHalf, home: faHouse, search: faMagnifyingGlass, clip: faPaperclip, plus: faPlus, out: faRightFromBracket, upload: faUpload, users: faUsers, wand: faWandMagicSparkles, close: faXmark,
}
export type IconName = keyof typeof icons

export function Icon({ of, size = 16, color }: { of: IconName; size?: number; color?: string }) {
  const [w, h, , , path] = (icons[of] as IconDefinition).icon
  return <svg viewBox={`0 0 ${w} ${h}`} height={size} width={size * Math.max(1, w / h)} fill={color ?? 'currentColor'} aria-hidden="true">{[path].flat().map((d) => <path key={d} d={d} />)}</svg>
}

export const Logo = () => <><span className="logo-mark"><Icon of="calculator" size={19} /></span>{BRAND}</>

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & { look?: 'primary' | 'dark' | 'danger' | 'quiet'; icon?: IconName; busy?: boolean; full?: boolean }
export function Button({ look, icon, busy, full, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button type="button" className={['btn', look, full && 'full', className].filter(Boolean).join(' ')} disabled={disabled || busy} aria-busy={busy || undefined} {...rest}>
      {icon && <Icon of={icon} size={15} />}{busy ? 'One moment…' : children}
    </button>
  )
}

/** Runs one action at a time, so a double tap cannot do it twice, and explains any failure. */
export function useAction() {
  const running = useRef(false)
  const [busy, setBusy] = useState(false)
  const run = async (action: () => Promise<unknown>, done?: string) => {
    if (running.current) return false
    running.current = true
    setBusy(true)
    try {
      await action()
      if (done) toast(done)
      return true
    } catch (e) {
      toast(explainError(e), true)
      return false
    } finally {
      running.current = false
      setBusy(false)
    }
  }
  return [busy, run] as const
}

export function Dialog({ title, onClose, children, footer, wide, onSubmit }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean; onSubmit?: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()
  useEffect(() => {
    const d = ref.current!
    const from = document.activeElement
    if (!d.open) d.showModal()
    return () => { d.close(); if (from instanceof HTMLElement && from.isConnected) from.focus() }
  }, [])
  const inside = (
    <>
      <div className="dlg-head"><h2 id={id}>{title}</h2><button type="button" className="icon-btn bare" onClick={onClose} aria-label="Close"><Icon of="close" size={18} /></button></div>
      <div className="dlg-body">{children}</div>
      {footer && <div className="dlg-foot">{footer}</div>}
    </>
  )
  return (
    <dialog ref={ref} className={wide ? 'wide' : undefined} aria-labelledby={id} onCancel={(e) => { e.preventDefault(); onClose() }}>
      {onSubmit ? <form className="dlg" noValidate onSubmit={(e) => { e.preventDefault(); onSubmit() }}>{inside}</form> : <div className="dlg">{inside}</div>}
    </dialog>
  )
}

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes: () => Promise<unknown>; onClose: () => void }) {
  const [busy, run] = useAction()
  return (
    <Dialog title={title} onClose={onClose} footer={<><Button onClick={onClose}>Keep it</Button><Button look="danger" busy={busy} onClick={async () => { if (await run(onYes)) onClose() }}>{action}</Button></>}>
      <p>{text}</p>
    </Dialog>
  )
}

interface FieldProps { label: string; hint?: ReactNode; error?: string | null; className?: string }
export function Field({ label, hint, error, className, children }: FieldProps & { children: (a: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode }) {
  const id = useId()
  return (
    <div className={`field ${className ?? ''}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, 'aria-invalid': !!error, 'aria-describedby': error || hint ? `${id}-note` : undefined })}
      {error ? <span className="err" id={`${id}-note`}>{error}</span> : hint ? <span className="hint" id={`${id}-note`}>{hint}</span> : null}
    </div>
  )
}

export function TextField({ value, onChange, type = 'text', area, list, autoComplete, placeholder, maxLength = 200, inputMode, min, max, ...f }: FieldProps & {
  value: string; onChange: (v: string) => void; type?: string; area?: boolean; list?: string; autoComplete?: string; placeholder?: string; maxLength?: number; inputMode?: 'numeric' | 'tel' | 'email'; min?: string; max?: string
}) {
  const shared = { className: 'input', value, placeholder, maxLength, onChange: (e: { target: { value: string } }) => onChange(e.target.value) }
  return <Field {...f}>{(a) => (area ? <textarea {...a} {...shared} rows={4} /> : <input {...a} {...shared} type={type} list={list} autoComplete={autoComplete ?? 'off'} inputMode={inputMode} min={min} max={max} />)}</Field>
}

/** Blank is allowed. Anything typed that is not clearly an amount is refused, never guessed. */
export const moneyError = (text: string) => (text.trim() && parseMoney(text) === null ? 'Type an amount like 1250.00' : null)
export const moneyOr0 = (text: string) => (text.trim() ? parseMoney(text) : 0)

export function MoneyField({ value, onChange, error, ...f }: FieldProps & { value: string; onChange: (v: string) => void }) {
  return <Field {...f} error={error ?? moneyError(value)}>{(a) => <div className="money"><input {...a} className="input" value={value} inputMode="decimal" autoComplete="off" placeholder="0.00" maxLength={30} onChange={(e) => onChange(e.target.value)} /></div>}</Field>
}

export type Option = readonly [value: string, label: string]
export function SelectField({ value, onChange, options, blank, ...f }: FieldProps & { value: string; onChange: (v: string) => void; options: readonly Option[]; blank?: string }) {
  return (
    <Field {...f}>{(a) => (
      <select {...a} className="input" value={value} onChange={(e) => onChange(e.target.value)}>
        {blank !== undefined && <option value="">{blank}</option>}
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    )}</Field>
  )
}

export const Check = ({ label, checked, onChange }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void }) => (
  <label className="check"><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
)

export function Tabs<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: readonly (readonly [T, string])[] }) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map(([v, l], i) => (
        <button key={v} type="button" role="tab" aria-selected={v === value} tabIndex={v === value ? 0 : -1} onClick={() => onChange(v)}
          onKeyDown={(e) => {
            const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
            if (!step) return
            const n = (i + step + options.length) % options.length
            onChange(options[n]![0]);
            (e.currentTarget.parentElement!.children[n] as HTMLElement).focus()
          }}>{l}</button>
      ))}
    </div>
  )
}

export const initials = (name: string) => {
  const words = name.replace(/&/g, ' ').split(/\s+/).filter((w) => /^[\p{L}\d]/u.test(w))
  return ((words[0]?.[0] ?? '?') + (words[1]?.[0] ?? '')).toUpperCase()
}
export function Avatar({ name }: { name: string }) {
  let h = 0
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) >>> 0
  return <span className={`avatar a${h % 5}`} aria-hidden="true">{initials(name)}</span>
}

export const Empty = ({ title, text, children }: { title: string; text?: string; children?: ReactNode }) => <div className="empty"><h3>{title}</h3>{text && <p>{text}</p>}{children}</div>

export function PageHead({ title, text, children }: { title: string; text?: ReactNode; children?: ReactNode }) {
  return <header className="head"><div className="head-text"><h1>{title}</h1>{text && <p>{text}</p>}</div>{children && <div className="head-tools">{children}</div>}</header>
}
