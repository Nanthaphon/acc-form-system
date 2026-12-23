// A document as an Excel workbook — laid out like the sheet the preview prints:
// the company's logo and name, the title in its box, the rule under them, the
// requester's line, the table, the figures under it, the amount in words, the
// signature blocks and the notes, in that order and in those places.
//
// "ไม่เพี้ยน" is the whole point, so every cell is written as what it is:
// - text columns (PC Code, account numbers, names) are text, never numbers —
//   a leading 0 stays and a long number never turns into 6.36E+09;
// - dates are real dates (a date serial shown dd/mm/yyyy), so no regional
//   setting can swap the day and the month;
// - amounts are real numbers shown with two decimals, and the totals are SUM
//   formulas that carry the document's own figure;
// - the workbook is UTF-8 XML in Tahoma, so Thai reads as Thai;
// - every text is cut clean of the blank space it picked up on the way in
//   (a pasted "0582832579␣␣␣␣" is written as 0582832579), and a column of
//   codes or account numbers is wide enough that none breaks across lines.
// Columns are the form's own visible columns, in its order. Everything above
// and below the table is laid across those same columns by merging cells, so
// the table stays a plain table — nothing in it is merged — and can be sorted,
// filtered and edited like any other.

import type { Company, DocSignature, ExpenseHeader, ExpenseRow, FormColumn, FormSettings } from '../../types/schema'
import { EXPENSE_CLAIM_DEFAULTS, formSignatureBlocks, isTextCol, seqColumnWidth, showSeqColumn } from '../../types/schema'
import { columnLetter, excelDate, writeXlsx } from '../../shared/xlsxWrite'
import type { Cell, Sheet, Style } from '../../shared/xlsxWrite'
import { bahtText } from '../../shared/bahttext'
import { autoValue, blankFor, formatTemplateValue, parseTemplate } from '../../shared/bodyTemplate'
import type { AutoValues } from '../../shared/bodyTemplate'
import { computeColumnTotals, computeRow, printWidthsMm, rowHasNumbers, visibleColumns, PRINT_TABLE_MM } from './calc'
import { columnAmountWords, documentSummary } from './summary'
import { cleanText } from '../../shared/cleanText'
import { formatDate } from '../../shared/date'
import { fitLogo, logoForExcel } from './excelLogo'
import type { LogoImage } from './excelLogo'

export interface ExcelDocument {
  company: Company | null
  header: ExpenseHeader
  items: ExpenseRow[]
  docNumber: string
  settings?: FormSettings
  signatures?: DocSignature[]
  voided?: boolean
  replacedBy?: string | null
  createdAt?: number | null
}

const DEFAULT_COMPANY = 'GLOBE SYNDICATE (THAILAND) CO.,LTD.'
const DEFAULT_ADDRESS =
  '1252/1 อาคารทรูทาวเวอร์ อาคาร 2 ชั้น 6 ถนนพัฒนาการ แขวงสวนหลวง เขตสวนหลวง กรุงเทพฯ'

type Row = (Cell | string | null | undefined)[]

const text = cleanText
const filled = (v: unknown): boolean => text(v) !== ''

// Every text cell cut clean — the one pass that covers the heading, the table,
// the paragraphs and the signatures alike.
function cleanCell(c: Cell | string | null | undefined): Cell | string | null | undefined {
  if (typeof c === 'string') return cleanText(c)
  if (c && typeof c.v === 'string' && !c.f) return { ...c, v: cleanText(c.v) }
  return c
}

// The longest run a cell cannot break at — codes, account numbers, e-mail
// addresses (Latin letters, digits, signs) with no space to wrap on. Thai text
// is left out: it wraps on its own and would only stretch the column.
const MAX_UNBROKEN = 30
function unbrokenLength(c: Cell | string | null | undefined): number {
  const v = typeof c === 'string' ? c : c?.v
  if (typeof v !== 'string') return 0
  return Math.max(0, ...v.split(/\s+/).filter(t => /^[\x21-\x7E]+$/.test(t)).map(t => t.length))
}

// A date from the document: a real date when it is one, else the text as typed.
function dateCell(raw: unknown, style: Style, textStyle?: Style): Cell {
  const serial = typeof raw === 'string' ? excelDate(raw) : null
  return serial !== null ? { v: serial, s: style } : { v: text(raw), s: textStyle }
}

// A paragraph with its {{blanks}} filled in, the way the sheet prints it — one
// line of text for each line of it.
function paragraphLines(source: string | undefined, values: Record<string, string> | undefined, auto: AutoValues): string[] {
  if (!source?.trim()) return []
  const filledText = parseTemplate(source).map(p => {
    if (p.kind === 'text') return p.text
    const v = p.field.type === 'auto' ? autoValue(p.field.source, auto) : formatTemplateValue(p.field, values?.[p.field.key])
    return v || blankFor(p.field)
  }).join('')
  return filledText.split('\n')
}

// ---------------------------------------------------------------- geometry

// A column's width is in characters of the default font; about 7 pixels each, plus 5 of padding.
const px = (chars: number) => Math.round(chars * 7 + 5)
const LOGO_BOX = 64           // the logo fills the heading's two rows beside the name; this is the least width it is given
const sumChars = (w: number[], from: number, to: number) => w.slice(from, to).reduce((s, x) => s + x, 0)

// Thai vowels and tone marks sit above or below a letter and take no room of their own.
const COMBINING = /[\u0e31\u0e34-\u0e3a\u0e47-\u0e4e]/g
const textWidth = (s: string) => s.replace(COMBINING, '').length

// How many lines a text takes in a box `chars` wide — to give a wrapped row the height it needs.
// A Thai letter, bold especially, is a little wider than the digit a column's
// width is counted in; a row a line too tall wastes a little paper, one a line
// too short cuts the text off.
const THAI_WIDER = 1.15
function linesIn(s: string, chars: number): number {
  const room = Math.max(4, chars)
  return s.split('\n').reduce((sum, part) => sum + Math.max(1, Math.ceil((textWidth(part) * THAI_WIDER) / room)), 0)
}
const LINE_PT = 14.5

// The columns from..to cut into `parts` runs, each at least `min` columns (when
// there are that many to give): of about equal width, or — given `weights` —
// in those proportions, so a run meant for a long text is the longer one.
function cuts(w: number[], parts: number, from: number, to: number, min = 1, weights?: number[]): [number, number][] {
  const count = Math.max(1, Math.min(parts, Math.floor((to - from) / min) || 1))
  const total = sumChars(w, from, to)
  const out: [number, number][] = []
  let start = from
  for (let i = 1; i <= count; i++) {
    let end: number
    if (i === count) end = to
    else {
      const share = weights ? weights.slice(0, i).reduce((a, b) => a + b, 0) / weights.slice(0, count).reduce((a, b) => a + b, 0) : i / count
      const target = total * share
      const room = to - (count - i) * min       // leave each part still to come its minimum
      end = start + min
      while (end < room && sumChars(w, from, end) < target) end++
      // the nearer of the two boundaries around the target
      if (end - 1 >= start + min && Math.abs(sumChars(w, from, end - 1) - target) < Math.abs(sumChars(w, from, end) - target)) end--
    }
    out.push([start, end])
    start = end
  }
  return out
}

// Where a label ends and its value begins inside a run of columns: the label
// gets as many columns as its text needs, the value at least one.
function labelEnd(w: number[], from: number, to: number, label: string): number {
  const need = textWidth(label) * 1.15 + 1.5
  let k = from + 1
  while (k < to - 1 && sumChars(w, from, k) < need) k++
  return k
}

// ---------------------------------------------------------------- layout

interface Place { c: number; span?: number; cell: Cell | string }

// The sheet being built a row at a time, every row as wide as the table.
class Layout {
  rows: Row[] = []
  merges: string[] = []
  heights: Record<number, number> = {}
  readonly n: number
  constructor(n: number) { this.n = n }

  /** The Excel row number (from 1) the next row will have. */
  get next(): number { return this.rows.length + 1 }

  add(places: Place[] = [], height?: number): number {
    const r: Row = Array.from({ length: this.n }, () => null)
    const rowNo = this.next
    for (const p of places) {
      const span = Math.max(1, Math.min(p.span ?? 1, this.n - p.c))
      r[p.c] = cleanCell(p.cell)
      const style = typeof p.cell === 'string' ? undefined : p.cell.s
      // A border has to be on every cell of a merged range to be drawn all round it.
      for (let k = 1; k < span; k++) r[p.c + k] = { v: '', s: style }
      if (span > 1) this.merges.push(`${columnLetter(p.c)}${rowNo}:${columnLetter(p.c + span - 1)}${rowNo}`)
    }
    this.rows.push(r)
    if (height) this.heights[rowNo] = height
    return rowNo
  }

  gap(height = 7): void { this.add([], height) }
}

/** The document as one worksheet. */
export function documentSheet(doc: ExcelDocument, logo?: LogoImage | null): Sheet {
  const settings = doc.settings ?? EXPENSE_CLAIM_DEFAULTS
  const formCode = doc.header.issuedFormCode ?? settings.formCode
  const cols = settings.columns
  const { header, tax, hasTax, lines } = documentSummary(cols, doc.header, doc.items)
  const vcols = visibleColumns(cols)
  const withSeq = showSeqColumn(settings)
  const offset = withSeq ? 1 : 0
  const computed = doc.items.map(r => computeRow(cols, r))
  const totals = computeColumnTotals(cols, doc.items)
  const firstNumericIdx = vcols.findIndex(c => !isTextCol(c.type))
  const hasNumericCols = firstNumericIdx >= 0
  const auto: AutoValues = { company: doc.company?.name, amount: tax.netTotal, requester: `${header.firstName} ${header.lastName}`, position: header.position }

  // ---- the table's cells, and from them the width of each column
  const headCells: string[] = [...(withSeq ? ['ลำดับ'] : []), ...vcols.map(c => c.label)]
  const bodyCells: Cell[][] = computed.map((row, i) => [
    ...(withSeq ? [{ v: i + 1, s: 'cellNum' } as Cell] : []),
    ...vcols.map(col => tableCell(cols, row, col)),
  ].map(c => cleanCell(c) as Cell))

  // Widths follow the printed sheet's proportions.
  const mm = printWidthsMm(withSeq ? seqColumnWidth(settings) : 0, vcols.map(c => c.width), PRINT_TABLE_MM)
  const widths = [...(withSeq ? [mm.seq] : []), ...mm.cols].map(w => Math.max(8, Math.round(w * 0.6)))
  // A column never narrower than its longest code: "0582832579" split into
  // "058283257 / 9" reads as a different account.
  for (const row of bodyCells) {
    row.forEach((c, i) => {
      const len = Math.min(MAX_UNBROKEN, unbrokenLength(c))
      if (len && i < widths.length) widths[i] = Math.max(widths[i], len + 2)
    })
  }
  // Something to lay the heading across, even for a form with no columns.
  while (widths.length < 2) widths.push(14)
  const n = widths.length
  const total = sumChars(widths, 0, n)
  const L = new Layout(n)

  // ---- the heading: logo, company and address, the title in its box
  const brandName = doc.company?.headerName || DEFAULT_COMPANY
  const address = doc.company?.address || DEFAULT_ADDRESS
  const title = settings.title

  let textStart = 0
  if (logo) {
    let width = 0
    while (textStart < n - 1 && width < LOGO_BOX + 14) { width += px(widths[textStart]); textStart++ }
  }
  const titleChars = Math.max(22, Math.ceil(textWidth(title) * 1.5) + 4)
  let titleCols = 0
  for (let k = n - 1, got = 0; k >= 0 && got < titleChars; k--) { got += widths[k]; titleCols++ }
  // The title sits in a box at the right when there is room beside the name; else under it.
  const beside = n >= 5 && n - titleCols >= textStart + 2
  const brandEnd = beside ? n - titleCols : n
  const brandChars = sumChars(widths, textStart, brandEnd)

  const topRow = L.next
  const addressHeight = Math.max(21, linesIn(address, brandChars) * LINE_PT + 6)
  // The logo takes the whole corner: the columns before the name, the height of the two heading rows.
  let logoArea = { w: LOGO_BOX, h: LOGO_BOX }
  if (logo) {
    let w = 0
    for (let k = 0; k < textStart; k++) w += px(widths[k])
    logoArea = { w: Math.max(24, w - 10), h: Math.max(24, Math.round((25 + addressHeight) * 4 / 3) - 10) }
  }
  const boxRow = (first: boolean): Place[] => Array.from({ length: titleCols }, (_, k) => ({
    c: brandEnd + k, cell: { v: first && k === 0 ? title : '', s: 'pTitleBox' } as Cell,
  }))
  L.add([
    { c: textStart, span: brandEnd - textStart, cell: { v: brandName, s: 'pBrand' } },
    ...(beside ? boxRow(true) : []),
  ], 25)
  L.add([
    { c: textStart, span: brandEnd - textStart, cell: { v: address, s: 'pAddress' } },
    ...(beside ? boxRow(false) : []),
  ], addressHeight)
  if (beside) L.merges.push(`${columnLetter(brandEnd)}${topRow}:${columnLetter(n - 1)}${topRow + 1}`)
  else L.add([{ c: 0, span: n, cell: { v: title, s: 'pTitleBox' } }], 27)
  // The rule under the heading
  L.add(Array.from({ length: n }, (_, c): Place => ({ c, cell: { v: '', s: 'pRule' } })), 5)

  if (doc.voided) {
    L.add([{ c: 0, span: n, cell: { v: `เอกสารฉบับนี้ถูกยกเลิกแล้ว${doc.replacedBy ? ` — ใช้ฉบับ ${doc.replacedBy} แทน` : ''}`, s: 'pVoid' } }], 22)
  }

  // label + value pairs, several to a row, each pair on its own run of columns
  // What a field needs in characters: its label, its value, a little to breathe.
  const need = (it: { label: string; value: Cell }) =>
    Math.max(12, textWidth(it.label) * THAI_WIDER + 1.5 + (typeof it.value.v === 'number' ? 11 : textWidth(String(it.value.v)) * THAI_WIDER) + 3)
  const fieldRows = (items: { label: string; value: Cell }[], perRow: number) => {
    const per = Math.max(1, Math.min(perRow, Math.floor(n / 2)))   // a label column and a value column each
    for (let i = 0; i < items.length; i += per) {
      const chunk = items.slice(i, i + per)
      const runs = cuts(widths, chunk.length, 0, n, 2, chunk.map(need))
      const places: Place[] = []
      chunk.forEach((it, k) => {
        const [a, b] = runs[k]
        const mid = labelEnd(widths, a, b, it.label)
        places.push({ c: a, span: mid - a, cell: { v: it.label, s: 'pLabel' } }, { c: mid, span: b - mid, cell: it.value })
      })
      L.add(places, 20)
    }
  }

  // ---- who and when: document number, the day it was made, the form's code
  const meta: { label: string; value: Cell }[] = [{ label: 'เลขที่เอกสาร', value: { v: doc.docNumber, s: 'bold' } }]
  if (doc.createdAt) meta.push({ label: 'วันที่', value: dateCell(isoDay(doc.createdAt), 'date') })
  if (formCode) meta.push({ label: 'รหัสฟอร์ม', value: { v: formCode, s: 'pLabel' } })
  L.gap(4)
  fieldRows(meta, 3)

  // ---- เรื่อง / เรียน at the left, the ticked categories in two columns at the right
  const about = [
    settings.subject ? `เรื่อง   ${settings.subject}` : '',
    settings.attention ? `เรียน   ${settings.attention}` : '',
  ].filter(Boolean)
  const ticks = settings.categories.filter(Boolean).map(label => `${header.categories.includes(label) ? '☑' : '☐'} ${label}`)
  if (about.length || ticks.length) {
    L.gap()
    if (n >= 4 && ticks.length) {
      // The categories take the right-hand part; the left keeps room for the subject.
      const leftEnd = Math.min(Math.max(1, nearest(widths, total * 0.4)), n - 2)
      const right = cuts(widths, 2, leftEnd, n)
      const rows = Math.max(about.length, Math.ceil(ticks.length / 2))
      for (let r = 0; r < rows; r++) {
        const places: Place[] = []
        if (about[r]) places.push({ c: 0, span: leftEnd, cell: { v: about[r], s: 'pLabel' } })
        for (let k = 0; k < 2; k++) {
          const tick = ticks[r * 2 + k]
          if (tick) places.push({ c: right[k]?.[0] ?? leftEnd, span: (right[k]?.[1] ?? n) - (right[k]?.[0] ?? leftEnd), cell: { v: tick, s: 'pLabel' } })
        }
        L.add(places, 20)
      }
    } else {
      for (const line of [...about, ...ticks]) L.add([{ c: 0, span: n, cell: { v: line, s: 'pLabel' } }], 20)
    }
  }

  // ---- the requester's line, and the form's own header fields
  if (settings.showRequester !== false) {
    L.gap()
    const who = [
      { label: 'ชื่อ', value: { v: header.firstName, s: 'pValue' } as Cell },
      { label: 'นามสกุล', value: { v: header.lastName, s: 'pValue' } as Cell },
      { label: 'ตำแหน่ง', value: { v: header.position, s: 'pValue' } as Cell },
      { label: 'Job', value: { v: header.job, s: 'pValue' } as Cell },
    ]
    // All four on one line, as printed, when the sheet is wide enough for what they say.
    fieldRows(who, n >= 8 && who.reduce((s, it) => s + need(it), 0) <= total * 0.95 ? 4 : 2)
  }
  for (const f of settings.headerFields ?? []) {
    const raw = header.fields?.[f.id] ?? ''
    L.gap(4)
    fieldRows([{ label: f.label, value: f.type === 'date' ? dateCell(raw, 'pValueDate', 'pValue') : { v: raw, s: 'pValue' } }], 1)
  }

  // A paragraph across the whole width, tall enough for all its lines.
  const paragraph = (lines: string[], style: Style = 'pPara', pt = LINE_PT, widthFactor = 1) => {
    for (const line of lines) {
      const rows = linesIn(line, total * widthFactor)
      L.add([{ c: 0, span: n, cell: { v: line, s: style } }], Math.max(pt, rows * pt + 2))
    }
  }
  const intro = paragraphLines(settings.introText, header.fields, auto)
  if (intro.length) { L.gap(); paragraph(intro) }

  // ---- the table
  L.gap(8)
  L.add(headCells.map((v, c): Place => ({ c, cell: { v, s: 'pTh' } })),
    Math.max(24, Math.max(...headCells.map((h, c) => linesIn(h, widths[c] - 1))) * LINE_PT + 6))
  const firstDataRow = L.next
  bodyCells.forEach(row => L.add(row.map((cell, c): Place => ({ c, cell }))))
  const lastDataRow = L.rows.length

  if (hasNumericCols) {
    const labelSpan = firstNumericIdx + offset
    const places: Place[] = []
    // A table that opens on a figure has no room for the label; its sums say enough.
    if (labelSpan > 0) places.push({ c: 0, span: labelSpan, cell: { v: 'รวมทั้งสิ้น', s: 'totalLabel' } })
    vcols.slice(firstNumericIdx).forEach((col, k) => {
      const c = labelSpan + k
      if (isTextCol(col.type)) { places.push({ c, cell: { v: '', s: 'cell' } }); return }
      const letter = columnLetter(c)
      const sum = totals[col.key] ?? 0
      places.push({ c, cell: lastDataRow >= firstDataRow
        ? { v: sum, f: `SUM(${letter}${firstDataRow}:${letter}${lastDataRow})`, s: 'totalMoney' }
        : { v: sum, s: 'totalMoney' } })
    })
    L.add(places)
  }

  // ---- the tax summary, in a block at the right under the table's last column
  if (hasTax) {
    L.gap()
    const amountAt = n - 1
    const longest = Math.max(...lines.map(l => textWidth(l.label)))
    let blockStart = amountAt - 1
    while (blockStart > 0 && sumChars(widths, blockStart, amountAt) < longest * 1.15 + 2) blockStart--
    for (const l of lines) {
      const labelStyle: Style = l.rule ? (l.bold ? 'labelRightBoldRule' : 'labelRightRule') : (l.bold ? 'labelRightBold' : 'labelRight')
      const moneyStyle: Style = l.rule ? (l.bold ? 'moneyBoldRule' : 'moneyRule') : (l.bold ? 'moneyBold' : 'money')
      L.add([
        { c: blockStart, span: amountAt - blockStart, cell: { v: l.label, s: labelStyle } },
        { c: amountAt, cell: { v: l.minus ? -l.amount : l.amount, s: moneyStyle } },
      ])
    }
  }

  // ---- the amount in words, in a box across the width
  const wordsLines: string[] = columnAmountWords(cols, totals).map(line => line.text)
  if (!wordsLines.length && hasNumericCols && settings.showAmountWords !== false) {
    wordsLines.push(`เป็นจำนวนเงิน  ${bahtText(tax.netTotal)}`)
  }
  if (wordsLines.length) {
    L.gap(10)
    wordsLines.forEach((line, i) => {
      if (i > 0) L.gap(4)
      L.add([{ c: 0, span: n, cell: { v: line, s: 'pBox' } }], Math.max(22, linesIn(line, total) * LINE_PT + 6))
    })
  }

  const body = paragraphLines(settings.bodyText, header.fields, auto)
  if (body.length) { L.gap(10); paragraph(body) }

  // ---- signatures, three to a row: a line to sign on, the block's name, who signed and when
  // (the signatures themselves are pictures of people's handwriting: they stay on the PDF)
  const blocks = formSignatureBlocks(settings)
  if (blocks.length) {
    // Each block at least two columns wide, so a column is left between one block's line and the next's.
    const per = Math.max(1, Math.min(3, Math.floor(n / 2)))
    const cutRuns = cuts(widths, per, 0, n, 2)
    // A block stops a column short of the next, so its line, name and date sit under one another.
    const runs = cutRuns.map(([a, b], k) => [a, k < cutRuns.length - 1 && b - a >= 2 ? b - 1 : b] as [number, number])
    for (let i = 0; i < blocks.length; i += per) {
      const chunk = blocks.slice(i, i + per)
      const signed = chunk.map(b => doc.signatures?.find(x => x.blockId === b.id)).map(s => (s?.status === 'signed' ? s : undefined))
      L.gap(12)
      // the line to sign on stops a column short of the next block's, so they do not run together
      L.add(chunk.map((_, k): Place[] => {
        const [a, end] = runs[k]
        return Array.from({ length: end - a }, (_, j) => ({ c: a + j, cell: { v: '', s: 'pSigLine' as Style } }))
      }).flat(), 38)
      L.add(chunk.map((b, k): Place => ({ c: runs[k][0], span: runs[k][1] - runs[k][0], cell: { v: b.label, s: 'pCenter' } })), 21)
      if (signed.some(Boolean)) {
        L.add(chunk.map((_, k): Place => ({ c: runs[k][0], span: runs[k][1] - runs[k][0], cell: { v: signed[k] ? `(${signed[k]!.assignedName ?? ''})` : '', s: 'pCenter' } })), 20)
      }
      L.add(chunk.map((_, k): Place => ({
        c: runs[k][0], span: runs[k][1] - runs[k][0],
        cell: { v: `วันที่ ${signed[k]?.signedAt ? formatDate(signed[k]!.signedAt) : '................'}`, s: 'pCenter' },
      })), 21)
    }
  }

  // ---- notes, small, at the foot
  const notes = (settings.notes ?? []).filter(n => (n ?? '').trim() !== '')
  if (notes.length) {
    L.gap(12)
    L.add([{ c: 0, span: n, cell: { v: 'หมายเหตุ:', s: 'pNoteBold' } }], 16)
    paragraph(notes, 'pNote', 13, 1.15)
  }

  const image = logo ? fitLogo(logo, logoArea.w, logoArea.h) : null
  return {
    name: sheetName(doc.docNumber),
    cols: widths.map(width => ({ width })),
    rows: L.rows,
    rowHeights: L.heights,
    merges: L.merges,
    images: logo && image ? [{
      bytes: logo.bytes, type: logo.type, col: 0, row: 0, dx: 5, dy: 5 + Math.round((logoArea.h - image.height) / 2),
      width: image.width, height: image.height, name: 'Logo',
    }] : undefined,
    hideGridlines: true,
    margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5 },
    fitToWidth: true,
  }
}

// The column boundary nearest to a given width into the sheet.
function nearest(w: number[], target: number): number {
  let best = 1, bestGap = Infinity, acc = 0
  for (let k = 1; k <= w.length; k++) {
    acc += w[k - 1]
    const gap = Math.abs(acc - target)
    if (gap < bestGap) { best = k; bestGap = gap }
  }
  return best
}

// One cell of the table, typed by its column.
function tableCell(cols: FormColumn[], row: ExpenseRow, col: FormColumn): Cell {
  const raw = row[col.key]
  if (col.type === 'date') return filled(raw) ? dateCell(text(raw), 'cellDate', 'cell') : { v: '', s: 'cell' }
  if (isTextCol(col.type)) return { v: text(raw), s: 'cell' }
  // A figure only once the row holds one — an empty row stays empty, as it prints.
  const has = col.type === 'calc' ? rowHasNumbers(cols, row) : filled(raw)
  return has ? { v: Number(raw) || 0, s: 'cellMoney' } : { v: '', s: 'cellMoney' }
}

// A timestamp's local calendar day as "yyyy-mm-dd" — the day the sheet prints.
function isoDay(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

// Excel refuses sheet names over 31 characters or holding : \ / ? * [ ]
function sheetName(docNumber: string): string {
  const clean = docNumber.replace(/[:\\/?*[\]]/g, '-').trim().slice(0, 31)
  return clean || 'เอกสาร'
}

/** The file name the download is saved under. */
export function excelFileName(docNumber: string): string {
  const clean = docNumber.replace(/[\\/:*?"<>|]/g, '-').trim()
  return `${clean || 'เอกสาร'}.xlsx`
}

/** The document as .xlsx bytes — with the company's logo, when it has one that can be had. */
export async function buildDocumentXlsx(doc: ExcelDocument): Promise<Uint8Array> {
  const logo = await logoForExcel(doc.company?.logo)
  return writeXlsx([documentSheet(doc, logo)])
}

export { XLSX_MIME } from '../../shared/xlsxWrite'
