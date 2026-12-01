import type { ExpenseRow, FormColumn } from '../../types/schema'
import { emptyRow } from '../../types/schema'
import { visibleColumns } from './calc'

// Rows brought in from Excel — pasted (Ctrl+C there, Ctrl+V in the table) or
// read from a filled-in template — turned into the form's own rows. Nothing
// here saves anything: the rows go into the form, to be looked over and saved
// the usual way. Columns the form works out itself (calc) are never taken
// from the sheet, so the totals are always the form's, not a copy of Excel's.

export interface ImportIssue { line: number; column: string; message: string }
export interface ImportResult {
  rows: ExpenseRow[]
  issues: ImportIssue[]
  /** The form's columns the sheet filled, in order. */
  columns: string[]
}

/** Tab-separated text as Excel puts it on the clipboard. A cell holding a line
 *  break or a quote comes wrapped in quotes ("a""b" is a"b). */
export function parseClipboard(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = '', quoted = false, atStart = true
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
      continue
    }
    if (ch === '"' && atStart) { quoted = true; atStart = false; continue }
    if (ch === '\t') { row.push(cell); cell = ''; atStart = true; continue }
    if (ch === '\r' && text[i + 1] === '\n') continue
    if (ch === '\n' || ch === '\r') { row.push(cell); rows.push(row); row = []; cell = ''; atStart = true; continue }
    cell += ch; atStart = false
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}

/** Whether clipboard text is more than one cell — a block from a sheet. */
export function isBlock(text: string): boolean {
  return /[\t\n]/.test(text.replace(/[\r\n]+$/, ''))
}

const norm = (s: string) => s.replace(/\s+/g, '').toLowerCase()

// ------------------------------------------------------------- values

/** "1,299.96", "฿ 257", "-" → a number; '' for a blank; null when it is not one. */
export function parseNumber(raw: string): number | '' | null {
  const s = raw.replace(/[,\s฿]/g, '').replace(/^\((.*)\)$/, '-$1')
  if (s === '' || s === '-') return ''
  const n = Number(s)
  return Number.isFinite(n) ? n : null
}

/** "11/11/2026", "11/11/2569" (พ.ศ.), "2026-11-11" or an Excel date serial →
 *  "2026-11-11"; '' for a blank; null when it is not a date. */
export function parseDate(raw: string): string | null {
  const s = raw.trim()
  if (!s) return ''
  let y: number, m: number, d: number
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (match) { y = +match[1]; m = +match[2]; d = +match[3] }
  else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s))) {
    d = +match[1]; m = +match[2]; y = +match[3]
    if (y < 100) y += y > 50 ? 2500 : 2000     // 69 is 2569 (พ.ศ.), 26 is 2026
  } else if (/^\d{5}(\.\d+)?$/.test(s)) {
    // Excel keeps a date as days since 30 Dec 1899.
    const t = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(s)) * 86_400_000)
    y = t.getUTCFullYear(); m = t.getUTCMonth() + 1; d = t.getUTCDate()
  } else return null
  if (y > 2400) y -= 543                     // พ.ศ.
  const t = new Date(Date.UTC(y, m - 1, d))
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return null
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

/** A choice as the form lists it: the same words, any case — or the code a
 *  longer choice starts with (SCB for "SCB ไทยพาณิชย์"). */
export function matchOption(raw: string, options: string[]): string | null {
  const v = norm(raw)
  if (!v) return ''
  const list = options.filter(o => o.trim())
  return list.find(o => norm(o) === v)
    ?? list.find(o => norm(o.split(/[\s(-]/)[0] ?? '') === v)
    ?? null
}

// ------------------------------------------------------------- rows

/** The columns a sheet can fill: what the form shows, less what it works out itself. */
export function fillableColumns(columns: FormColumn[]): FormColumn[] {
  return visibleColumns(columns).filter(c => c.type !== 'calc')
}

/**
 * Turn a block of cells into rows of the form.
 * - A first line that names the columns (a template, or a block copied with its
 *   heading) places each value by its heading, in any order.
 * - Otherwise the cells go into the form's columns left to right, as they sit
 *   on the sheet, starting from `startCol` (the column pasted into); a value
 *   landing on a column the form works out is passed over.
 */
export function importRows(columns: FormColumn[], grid: string[][], startCol = 0): ImportResult {
  const shown = visibleColumns(columns)
  const issues: ImportIssue[] = []
  const labelOf = (c: FormColumn) => c.label.replace(/\s+/g, ' ').trim()

  // A heading line: most of its cells are the form's column names.
  const head = grid[0] ?? []
  const byLabel = new Map(shown.map(c => [norm(c.label), c]))
  const named = head.filter(h => h.trim() && byLabel.has(norm(h))).length
  const hasHeading = named > 0 && named >= Math.ceil(head.filter(h => h.trim()).length / 2)
  const target: (FormColumn | undefined)[] = hasHeading
    ? head.map(h => byLabel.get(norm(h)))
    : Array.from({ length: Math.max(0, ...grid.map(r => r.length)) }, (_, i) => shown[startCol + i])
  const body = hasHeading ? grid.slice(1) : grid

  const rows: ExpenseRow[] = []
  body.forEach(cells => {
    if (!cells.some(c => c.trim())) return
    const line = rows.length + 1
    const row = emptyRow(columns)
    cells.forEach((raw, ci) => {
      const col = target[ci]
      if (!col || col.type === 'calc') return
      const value = raw.trim()
      const say = (message: string) => issues.push({ line, column: labelOf(col), message })
      if (col.type === 'number') {
        const n = parseNumber(value)
        if (n === null) say(`"${value}" ไม่ใช่ตัวเลข`)
        row[col.key] = n ?? ''
      } else if (col.type === 'date') {
        const d = parseDate(value)
        if (d === null) say(`"${value}" ไม่ใช่วันที่`)
        row[col.key] = d ?? ''
      } else if (col.type === 'select') {
        const o = matchOption(value, col.options ?? [])
        if (o === null) say(`"${value}" ไม่มีในตัวเลือก`)
        row[col.key] = o ?? value
      } else {
        // An account or ID number Excel turned into 4.37E+09 has lost its digits.
        if (/^\d(\.\d+)?e\+\d+$/i.test(value)) say(`"${value}" ถูก Excel แปลงเป็นเลขย่อ — ตัวเลขหาย ให้ตั้งช่องใน Excel เป็นข้อความแล้วก๊อปใหม่`)
        row[col.key] = value
      }
    })
    rows.push(row)
  })

  const used = [...new Set(target.filter((c): c is FormColumn => !!c && c.type !== 'calc').map(labelOf))]
  return { rows, issues, columns: used }
}

/** A row nobody has typed anything into. */
export function isBlankRow(columns: FormColumn[], row: ExpenseRow): boolean {
  return fillableColumns(columns).every(c => String(row[c.key] ?? '').trim() === '')
}
