import type { FormColumn } from '../../types/schema'
import { columnLetter, writeXlsx } from '../../shared/xlsxWrite'
import type { Sheet, Style } from '../../shared/xlsxWrite'
import { fillableColumns } from './rowImport'

// The template for a form's table: its columns as headings, ready to be
// filled in Excel and brought back with "นำเข้าไฟล์". Only the columns
// someone types into — the ones the form works out are left to the form.
// Text columns are text in Excel too, so an account number keeps its 0s; a
// choice column offers the form's own choices as a drop-down.
export function templateSheets(columns: FormColumn[]): Sheet[] {
  const cols = fillableColumns(columns)
  const choices = cols.map((c, i) => ({ c, i })).filter(({ c }) => c.type === 'select' && (c.options ?? []).some(o => o.trim()))
  const styleOf = (c: FormColumn): Style => c.type === 'number' ? 'body' : c.type === 'date' ? 'date' : 'text'
  const main: Sheet = {
    name: 'รายการ',
    cols: cols.map(c => ({ width: Math.max(14, Math.min(40, c.label.length + 6)), style: styleOf(c) })),
    rows: [cols.map(c => ({ v: c.label.replace(/\s+/g, ' ').trim(), s: 'head' as const }))],
    freezeFirstRow: true,
    validations: choices.map(({ c, i }, n) => ({
      sqref: `${columnLetter(i)}2:${columnLetter(i)}1000`,
      type: 'list' as const,
      formula: `'ตัวเลือก'!$${columnLetter(n)}$2:$${columnLetter(n)}$${1 + (c.options ?? []).filter(o => o.trim()).length}`,
      alert: 'warning' as const,
      errorTitle: c.label,
      error: 'ค่านี้ไม่มีในตัวเลือกของฟอร์ม',
    })),
  }
  if (!choices.length) return [main]
  const longest = Math.max(...choices.map(({ c }) => (c.options ?? []).filter(o => o.trim()).length))
  const lists: Sheet = {
    name: 'ตัวเลือก',
    hidden: true,
    rows: [
      choices.map(({ c }) => c.label),
      ...Array.from({ length: longest }, (_, r) => choices.map(({ c }) => (c.options ?? []).filter(o => o.trim())[r] ?? '')),
    ],
  }
  return [main, lists]
}

export function buildTemplateXlsx(columns: FormColumn[]): Promise<Uint8Array> {
  return writeXlsx(templateSheets(columns))
}

export function templateFileName(formName: string): string {
  return `เทมเพลต-${(formName || 'แบบฟอร์ม').replace(/[\\/:*?"<>|]+/g, ' ').trim()}.xlsx`
}
