/** Turns a phone number as typed into the form WhatsApp links need, or null if it is not valid. */
export function waNumber(text: string | null | undefined): string | null {
  if (!text) return null
  const s = text.replace(/[\s().-]/g, '')
  if (!/^\+?\d+$/.test(s)) return null
  let digits = s.replace(/^\+/, '')
  if (s.startsWith('00')) digits = digits.slice(2)
  else if (s.startsWith('0')) digits = `27${digits.slice(1)}`
  else if (!s.startsWith('+') && digits.length === 9) digits = `27${digits}`
  if (digits.startsWith('270')) digits = `27${digits.slice(3)}`
  if (digits.startsWith('27')) return digits.length === 11 ? digits : null
  return s.startsWith('+') || s.startsWith('00') ? (digits.length >= 8 && digits.length <= 15 ? digits : null) : null
}
