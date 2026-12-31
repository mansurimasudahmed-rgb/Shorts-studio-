/** Reads CSV with commas, semicolons or tabs, quoted cells and any line ending. */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\ufeff/, '')
  const mark = detectMark(s)
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < s.length; i++) {
    const c = s[i]!
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = '' }
    else if (c === mark) { row.push(cell.trim()); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(cell.trim()); cell = ''
      if (row.some((x) => x !== '')) rows.push(row)
      row = []
    } else cell += c
  }
  row.push(cell.trim())
  if (row.some((x) => x !== '')) rows.push(row)
  return rows
}

function detectMark(s: string): string {
  const sample = s.split(/\r?\n/).filter((l) => l.trim()).slice(0, 10)
  let best = ','
  let bestScore = 0
  for (const mark of [';', '\t', ',']) {
    const counts = sample.map((l) => l.replace(/"[^"]*"/g, '').split(mark).length - 1)
    const score = Math.min(...counts.filter((n) => n > 0), Infinity)
    const lines = counts.filter((n) => n > 0).length
    if (lines > 0 && lines * 10 + score > bestScore) { best = mark; bestScore = lines * 10 + score }
  }
  return best
}

/**
 * Writes CSV. Text that a spreadsheet would run as a formula gets a leading apostrophe,
 * so a supplier named "=HYPERLINK(...)" cannot do anything when the file is opened.
 */
export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows.map((r) => r.map(cellText).join(',')).join('\r\n') + '\r\n'
}

function cellText(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return String(value)
  const safe = /^[=+\-@\t\r]/.test(value) && !/^-?\d+(\.\d+)?$/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function download(name: string, content: string | Blob, type = 'text/csv;charset=utf-8') {
  const blob = typeof content === 'string' ? new Blob(['\ufeff', content], { type }) : content
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
