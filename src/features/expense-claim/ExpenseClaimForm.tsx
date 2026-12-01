import { useLayoutEffect, useRef, useState } from 'react'
import { ALargeSmall, FileDown, FileUp, Link2, Minus, Plus, RotateCcw, Trash2 } from 'lucide-react'
import Papa from 'papaparse'
import ImportRowsModal from './ImportRowsModal'
import { importRows, isBlankRow, isBlock, parseClipboard } from './rowImport'
import type { ImportResult } from './rowImport'
import { loadChunk } from '../../shared/loadChunk'
import { saveFile } from '../../shared/saveFile'
import { uiAlert } from '../../components/dialog/dialogService'
import { ui } from '../../components/ui'
import type { ExpenseHeader, ExpenseRow, FormColumn, HeaderField } from '../../types/schema'
import { emptyRow, EXPENSE_CLAIM_DEFAULT_COLUMNS, isTextCol, sectionTitles, SEQ_COLUMN_WIDTH } from '../../types/schema'
import { computeRow, computeColumnTotals, isRowTicked, rowHasNumbers, round2, lineTaxBase, tableWht, taxBases, taxSubtotal, taxSummary, whtBaseColumn, whtInTable, visibleColumns, fillTableLayout, rowWhtRate, rowRetRate, ACTION_COL_PX, TICK_COL_PX, DISC_COL_PX, WHT_PRESETS, RET_PRESETS, ROW_VAT_KEY, ROW_WHT_KEY, ROW_WHT_RATE_KEY, ROW_RET_RATE_KEY, ROW_DISC_RATE_KEY, ROW_DISC_AMT_KEY, DISC_PRESETS, rowDiscRate, rowDiscAmount, lineDiscount, TICK, UNTICK } from './calc'
import { formatMoney } from '../../shared/money'
import DateInput from '../../components/DateInput'
import { AUTO_FIELDS, autoValue, parseTemplate, templateFields } from '../../shared/bodyTemplate'
import type { TemplateField } from '../../shared/bodyTemplate'
import { BLANK_LIMITS, blankWidth } from './blankSizing'
import { FEATURES } from '../../shared/features'
import TaxPanel from './TaxPanel'

// A tax (or discount) a line picks its own rate for in the table.
type RateKind = 'wht' | 'ret' | 'disc'
import GrowTextarea from '../../components/GrowTextarea'
import SelectMenu from '../../components/SelectMenu'
import { textPx, textSizeScale, DEFAULT_TEXT_PX, MAX_TEXT_PX, MIN_TEXT_PX } from '../../shared/textSize'

interface Props {
  /** The form's name — what its Excel template is called. */
  formName?: string
  header: ExpenseHeader
  items: ExpenseRow[]
  onHeaderChange: (h: ExpenseHeader) => void
  onItemsChange: (items: ExpenseRow[]) => void
  columns?: FormColumn[]
  categories?: string[]
  headerFields?: HeaderField[]
  introText?: string | null   // form paragraphs — their {{blanks}} are filled in here
  companyName?: string | null // for an automatic {{ชื่อบริษัท}} in them
  bodyText?: string | null
  requesterTitle?: string     // section headings, editable per form (see sectionTitles)
  itemsTitle?: string
  showSeq?: boolean           // show the ลำดับ column (default true)
  seqWidth?: number           // the ลำดับ column's printed width (mm), as the form sets it
}

// Larger or smaller text in the boxes being typed into — this form's own
// setting, saved with it. The document it prints as is untouched.
const STEP_BTN = 'inline-flex h-7 w-7 items-center justify-center text-stone-500 transition-colors hover:bg-stone-100 hover:text-stone-900 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent'

function TextSizePicker({ value, onChange }: { value: number; onChange: (px: number) => void }) {
  // What is being typed, while it is typed: "16" passes through "1", so the
  // size is taken — and kept within 10–20 — only once the typing is done.
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft === null) return
    const n = Number(draft)
    setDraft(null)
    if (draft.trim() !== '' && Number.isFinite(n)) onChange(textPx(n))
  }
  return (
    <span className="inline-flex items-center gap-1.5" title="ขนาดตัวอักษรในช่องกรอกของฟอร์มนี้ — ไม่มีผลกับเอกสารที่พิมพ์ออกมา">
      <ALargeSmall size={15} className="shrink-0 text-stone-400" aria-hidden />
      <span className="text-xs text-stone-500">ขนาดตัวอักษร</span>
      <span className="inline-flex items-center overflow-hidden rounded-lg border border-stone-200 bg-white">
        <button type="button" aria-label="ลดขนาดตัวอักษร" disabled={value <= MIN_TEXT_PX} onClick={() => onChange(value - 1)} className={STEP_BTN}>
          <Minus size={14} />
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={MIN_TEXT_PX}
          max={MAX_TEXT_PX}
          aria-label="ขนาดตัวอักษร (px)"
          value={draft ?? String(value)}
          onChange={e => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); commit() } }}
          className="h-7 w-9 border-x border-stone-200 text-center text-xs tabular-nums text-stone-900 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <button type="button" aria-label="เพิ่มขนาดตัวอักษร" disabled={value >= MAX_TEXT_PX} onClick={() => onChange(value + 1)} className={STEP_BTN}>
          <Plus size={14} />
        </button>
      </span>
      <span className="text-xs text-stone-400">px</span>
      {value !== DEFAULT_TEXT_PX && (
        <button type="button" aria-label="กลับเป็นขนาดปกติ" title={`กลับเป็น ${DEFAULT_TEXT_PX} px`} onClick={() => onChange(DEFAULT_TEXT_PX)}
          className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-stone-400 transition-colors hover:bg-stone-100 hover:text-stone-700">
          <RotateCcw size={14} />
        </button>
      )}
    </span>
  )
}

const CATEGORIES = ['ค่าไมล์เลทและค่าใช้จ่ายเดินทาง', 'ค่าใช้จ่ายต่างๆ', 'ค่าล่วงเวลา', 'ค่าเบี้ยเลี้ยง']

const cardClass = 'rounded-xl border border-stone-200 bg-white p-6'
const cardTitleClass = 'mb-4 text-[15px] font-semibold text-stone-900'
const labelClass = 'mb-1.5 block text-xs font-medium text-stone-500'
const inputClass = 'w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100'

const blankClass = 'inline-block rounded-md border border-stone-200 bg-white px-2 py-1 align-middle text-sm leading-normal text-stone-900 placeholder:text-stone-400 focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100'
// Off-screen copy of the blank's text, in the same font, used to measure it.
// Thai has no usable average character width, so `size` / `ch` units would be
// well off — only a real measurement is right.
const mirrorClass = 'pointer-events-none invisible absolute left-0 top-0 whitespace-pre px-2 text-sm leading-normal'

// An automatic field inside a paragraph: what the system fills in, shown where
// it will print, and not a box to type in — it changes where it comes from.
function AutoChip({ field, value }: { field: TemplateField; value: string }) {
  const from = AUTO_FIELDS.find(a => a.source === field.source)?.from ?? ''
  return (
    <span
      title={`เติมอัตโนมัติจาก${from}`}
      aria-label={`${field.label} (อัตโนมัติ)`}
      className="mx-1 inline-flex max-w-full items-center gap-1.5 rounded-md border border-dashed border-stone-300 bg-stone-100 px-2 py-1 align-middle text-sm leading-normal text-stone-700"
    >
      <Link2 size={13} className="shrink-0 text-stone-400" />
      {value ? <span className="truncate">{value}</span> : <span className="text-stone-400">{field.label} — มาจาก{from}</span>}
    </span>
  )
}

// One {{blank}} inside a paragraph, sized to sit in the running text and to
// grow with what is typed into it (see blankSizing).
function BlankInput({ field, value, onChange }: { field: TemplateField; value: string; onChange: (v: string) => void }) {
  const limits = BLANK_LIMITS[field.type]
  const mirror = useRef<HTMLSpanElement>(null)
  const [width, setWidth] = useState(limits.min)
  // offsetWidth is 0 where there is no layout (jsdom, before paint); blankWidth
  // falls back to the minimum, so the blank is never rendered at zero width.
  useLayoutEffect(() => { setWidth(blankWidth(mirror.current?.offsetWidth ?? 0, limits)) }, [value, field.label, limits])

  if (field.type === 'date') {
    return (
      <span className="mx-1 inline-block w-40 align-middle leading-normal" title={field.label}>
        <DateInput className={`${blankClass} w-full`} value={value} onChange={onChange} />
      </span>
    )
  }
  if (field.type === 'select') {
    // A choice the admin has since taken off the list stays on this document.
    const options = field.options ?? []
    const choices = value && !options.includes(value) ? [...options, value] : options
    return (
      <span className="mx-1 inline-block max-w-full align-middle leading-normal">
        <SelectMenu
          ariaLabel={field.label}
          title={field.label}
          style={{ minWidth: limits.min, maxWidth: limits.max }}
          className={`${blankClass} max-w-full`}
          value={value}
          onChange={onChange}
          options={[{ value: '', label: field.label }, ...choices.map(o => ({ value: o, label: o }))]}
        />
      </span>
    )
  }
  const number = field.type === 'number'
  return (
    <span className="relative mx-1 inline-block max-w-full align-middle leading-normal">
      {/* Measures the value, or the placeholder while the blank is empty. */}
      <span ref={mirror} aria-hidden className={mirrorClass}>{value || field.label}</span>
      <input
        aria-label={field.label}
        title={field.label}
        inputMode={number ? 'decimal' : undefined}
        style={{ width: `${width}px` }}
        className={`${blankClass} max-w-full text-left ${number ? 'tabular-nums' : ''}`}
        value={value}
        onChange={e => onChange(e.target.value)}
      />
    </span>
  )
}

// How far the fill-in table may be enlarged to fill its card (see ExpenseClaimForm).
const TABLE_ZOOM_MAX = 1.35   // past this the type outgrows the rest of the page

function fmt(n: number): string {
  return formatMoney(n)
}

export default function ExpenseClaimForm({ formName = '', header, items, onHeaderChange, onItemsChange, columns, categories, headerFields, introText, bodyText, companyName, requesterTitle, itemsTitle, showSeq = true, seqWidth = SEQ_COLUMN_WIDTH }: Props) {
  const cols = columns ?? EXPENSE_CLAIM_DEFAULT_COLUMNS
  const titles = sectionTitles({ requesterTitle, itemsTitle })
  const textSize = textPx(header.textSize)
  // The cells being typed into take the document's size; nothing else does.
  // And the sheet's own typeface: the app's is 2–6% wider, enough to wrap a
  // long detail at a different word on screen than on paper.
  const cellFont = { fontSize: `${textSize}px`, fontFamily: "'Sarabun', serif" }
  const setHField = (id: string, v: string) => onHeaderChange({ ...header, fields: { ...(header.fields ?? {}), [id]: v } })
  // Paragraphs that have blanks to fill (plain paragraphs need no input).
  const fillTexts = [introText, bodyText].filter((t): t is string => !!t && templateFields(t).length > 0)
  const vcols = visibleColumns(cols)
  // Each column as wide as it prints, so what is typed wraps as it will on paper.
  const layout = fillTableLayout(showSeq ? seqWidth : 0, vcols, textSizeScale(textSize))
  // The columns are ruled top to bottom, header to total, as on the sheet, in
  // a faint shade; the rounded frame around the table draws its outer edge.
  const COL_RULE = 'border-r border-r-stone-100'
  const hasColumns = vcols.length > 0
  const computed = items.map(r => computeRow(cols, r))
  const columnTotals = computeColumnTotals(cols, items)
  const total = taxSubtotal(cols, items)
  // Each tax is charged either on the whole document or on chosen lines, and
  // the two are decided separately: VAT on everything, withholding on two rows.
  // Both are held back for now (shared/features): until they are let out,
  // every tax is charged on the whole document, the way it always was.
  const scopes = FEATURES.taxPerRow ? { vat: header.vatScope, wht: header.whtScope, ret: header.retentionScope } : {}
  const onNet = FEATURES.taxOnNet ? { vat: header.vatOnNet, whtRate: header.whtOnNetRate } : undefined
  const vatByRow = !!header.vat && scopes.vat === 'rows'
  // A form whose own columns work out หัก ณ ที่จ่าย (whtRow) asks each line for
  // its rate always, and leaves withholding out of the sums below the table.
  const inTable = whtInTable(cols)
  // Every form picks withholding the same way: switched on, each line shows
  // its rate (the document's, until a line is given its own) and can change it.
  const whtByRow = inTable || (FEATURES.taxPerRow && !!header.whtRate)
  const whtEachLine = scopes.wht === 'rows'
  const bases = taxBases(cols, items, scopes, header.discount)
  const tax = taxSummary(total, header.vat, header.whtRate, header.retentionRate, bases, onNet)
  // What the paragraphs' automatic fields show — the same figures the sheet prints.
  const autoValues = { company: companyName, amount: tax.netTotal, requester: `${header.firstName} ${header.lastName}`, position: header.position }
  // Whether this document is taxed a second time, on what it comes to rather
  // than on its items.
  const taxedAgain = !!onNet?.vat || !!onNet?.whtRate
  // VAT picked line by line is a tick (it is always 7%); withholding and
  // ค่าประกันงาน are a rate per line, so their columns hold a choice instead.
  const tickPx = (t: { rate?: RateKind }) => t.rate === 'disc' ? DISC_COL_PX : TICK_COL_PX
  const tickCols: { key: string; label: string; rate?: RateKind }[] = [
    ...(vatByRow ? [{ key: ROW_VAT_KEY, label: 'VAT 7%' }] : []),
    ...(whtByRow ? [{ key: ROW_WHT_KEY, label: 'หัก ณ ที่จ่าย', rate: 'wht' as const }] : []),
    ...(!!header.retentionRate && scopes.ret === 'rows' ? [{ key: ROW_RET_RATE_KEY, label: 'ประกันงาน', rate: 'ret' as const }] : []),
    ...(header.discount?.scope === 'rows' ? [{ key: ROW_DISC_RATE_KEY, label: 'ส่วนลด', rate: 'disc' as const }] : []),
  ]

  // The table is the sheet's, at the size it prints — so a line typed in a box
  // breaks where it will on paper. To fill the card it is then enlarged as a
  // whole, type and boxes alike (zoom), which keeps every line break; stretching
  // only the columns broke lines at other words. Never past TABLE_ZOOM_MAX, and
  // never below its own size: a narrow screen scrolls instead.
  const seqPx = layout.seq
  const colPx = layout.cols
  const tablePx = (showSeq ? seqPx : 0) + colPx.reduce((s, w) => s + w, 0) + tickCols.reduce((s, t) => s + tickPx(t), 0) + ACTION_COL_PX
  const tableBox = useRef<HTMLDivElement>(null)
  const [boxWidth, setBoxWidth] = useState(0)
  useLayoutEffect(() => {
    const el = tableBox.current
    if (!el) return
    setBoxWidth(el.clientWidth)
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setBoxWidth(entry.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasColumns])
  // The frame's 1px edge on either side is not the table's room.
  const room = Math.max(0, boxWidth - 2)
  const zoom = room > 0 ? Math.min(TABLE_ZOOM_MAX, Math.max(1, Math.floor((room / tablePx) * 1000) / 1000)) : 1
  // Room the zoom cannot take up goes to the last (delete) column, so the
  // table spans the card while every column keeps its printed width.
  const spareLastPx = room > 0 ? Math.max(0, Math.floor(room / zoom - tablePx)) : 0
  // Lines where อื่นๆ was picked and the rate is still being typed, as "wht:3".
  const [otherRateRows, setOtherRateRows] = useState<Set<string>>(new Set())
  const setRowRate = (kind: RateKind, i: number, rate: number) => {
    const set: ExpenseRow = kind === 'wht' ? { [ROW_WHT_RATE_KEY]: rate, [ROW_WHT_KEY]: UNTICK }
      : kind === 'disc' ? { [ROW_DISC_RATE_KEY]: rate, [ROW_DISC_AMT_KEY]: '' } : { [ROW_RET_RATE_KEY]: rate }
    // One line given its own rate while the document withholds every line at
    // one: from now on each line carries a rate, the others keeping the one they had.
    if (kind === 'wht' && !inTable && !whtEachLine) {
      onHeaderChange({ ...header, whtScope: 'rows' })
      onItemsChange(items.map((r, x) => ({ ...r, ...(x === i ? set : { [ROW_WHT_RATE_KEY]: header.whtRate || 0, [ROW_WHT_KEY]: UNTICK }) })))
      return
    }
    onItemsChange(items.map((r, x) => x === i ? { ...r, ...set } : r))
  }
  const ratePresets = (kind: RateKind) => kind === 'wht' ? WHT_PRESETS : kind === 'disc' ? DISC_PRESETS : RET_PRESETS
  // What a line's rate comes to in baht, shown under its choice — so the
  // person picking 3% sees the 30.00 it takes, not only the percentage.
  const whtBase = whtBaseColumn(cols)
  const rateAmount = (kind: RateKind, i: number, rate: number): number => {
    if (!(rate > 0) || !items[i]) return 0
    const base = kind === 'wht' ? (whtBase ? Number(computed[i]?.[whtBase]) || 0 : 0) : lineTaxBase(cols, items[i])
    return round2(base * rate / 100)
  }
  const rateChoice = (kind: RateKind, i: number, rate: number): string =>
    kind === 'disc' && (otherRateRows.has(`discAmt:${i}`) || rowDiscAmount(items[i] ?? {}) > 0) ? 'amount'
    : otherRateRows.has(`${kind}:${i}`) || (rate > 0 && !ratePresets(kind).includes(rate)) ? 'other' : String(rate)
  // A line's discount in baht: the percentage goes, the amount stays.
  const setRowDiscAmount = (i: number, amount: number) =>
    onItemsChange(items.map((r, x) => x === i ? { ...r, [ROW_DISC_RATE_KEY]: '', [ROW_DISC_AMT_KEY]: amount || '' } : r))

  const categoryOptions = categories ?? CATEGORIES

  // ----- Lines from Excel (FEATURES.rowImport) -----
  // A block pasted into the table, or a filled-in template, is shown first
  // (ImportRowsModal) and goes into the table only when confirmed.
  const [importing, setImporting] = useState<ImportResult | null>(null)
  const fileBox = useRef<HTMLInputElement>(null)
  const typedRows = items.filter(r => !isBlankRow(cols, r))
  function onTablePaste(e: React.ClipboardEvent<HTMLDivElement>) {
    if (!FEATURES.rowImport) return
    const text = e.clipboardData.getData('text/plain')
    if (!isBlock(text)) return            // one cell: pasted as usual
    e.preventDefault()
    const at = (e.target as HTMLElement).closest<HTMLElement>('[data-col]')
    setImporting(importRows(cols, parseClipboard(text), at ? Number(at.dataset.col) : 0))
  }
  async function onFile(file: File | undefined) {
    if (!file) return
    try {
      const grid = /\.xlsx$/i.test(file.name)
        ? await (await loadChunk(() => import('../../shared/xlsx'))).readSheet(file)
        : (Papa.parse<string[]>(await file.text(), { skipEmptyLines: false }).data)
      setImporting(importRows(cols, grid))
    } catch (err) {
      uiAlert(`อ่านไฟล์ไม่สำเร็จ: ${(err as Error).message}`, { title: 'นำเข้าไฟล์ไม่สำเร็จ' })
    }
  }
  async function downloadTemplate() {
    try {
      const t = await loadChunk(() => import('./rowTemplate'))
      const { XLSX_MIME } = await loadChunk(() => import('../../shared/xlsxWrite'))
      saveFile(await t.buildTemplateXlsx(cols), t.templateFileName(formName), XLSX_MIME)
    } catch (err) {
      uiAlert(`สร้างเทมเพลตไม่สำเร็จ: ${(err as Error).message}`)
    }
  }
  function putRows(rows: ExpenseRow[], mode: 'replace' | 'append') {
    onItemsChange(mode === 'replace' ? rows : [...typedRows, ...rows])
    setImporting(null)
  }

  function setCell(rowIdx: number, key: string, value: string | number) {
    onItemsChange(items.map((r, i) => i === rowIdx ? { ...r, [key]: value } : r))
  }
  // Single-select: pick one category (clicking the selected one clears it).
  function selectCategory(c: string) {
    const has = header.categories.includes(c)
    onHeaderChange({ ...header, categories: has ? [] : [c] })
  }

  return (
    <div className="space-y-4">
      {/* Category — hidden when the form defines no categories */}
      {categoryOptions.length > 0 && (
        <div className={cardClass}>
          <h2 className={cardTitleClass}>ประเภทค่าใช้จ่าย</h2>
          <div className="flex flex-wrap gap-2">
            {categoryOptions.map(c => {
              const on = header.categories.includes(c)
              return (
                <label
                  key={c}
                  className={`flex cursor-pointer select-none items-center gap-2 rounded-lg border px-3.5 py-2 text-sm transition-colors ${
                    on ? 'border-clay-500 bg-clay-50 font-medium text-clay-700' : 'border-stone-200 text-stone-600 hover:border-stone-300'
                  }`}
                >
                  <input type="checkbox" className="hidden" checked={on} onChange={() => selectCategory(c)} />
                  <span
                    className={`flex h-[15px] w-[15px] items-center justify-center rounded-full border ${
                      on ? 'border-clay-500' : 'border-stone-300'
                    }`}
                  >
                    {on && <span className="h-[7px] w-[7px] rounded-full bg-clay-500" />}
                  </span>
                  {c}
                </label>
              )
            })}
          </div>
        </div>
      )}

      {/* Requester */}
      <div className={cardClass}>
        <h2 className={cardTitleClass}>{titles.requester}</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className={labelClass}>ชื่อ</label>
            <input className={inputClass} placeholder="ชื่อ" value={header.firstName} onChange={e => onHeaderChange({ ...header, firstName: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>นามสกุล</label>
            <input className={inputClass} placeholder="นามสกุล" value={header.lastName} onChange={e => onHeaderChange({ ...header, lastName: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>ตำแหน่ง</label>
            <input className={inputClass} placeholder="ตำแหน่ง" value={header.position} onChange={e => onHeaderChange({ ...header, position: e.target.value })} />
          </div>
          <div>
            <label className={labelClass}>Job</label>
            <input className={inputClass} placeholder="Job" value={header.job} onChange={e => onHeaderChange({ ...header, job: e.target.value })} />
          </div>
          {(headerFields ?? []).map(f => (
            <div key={f.id}>
              <label className={labelClass}>{f.label || 'ช่องเพิ่มเติม'}</label>
              {f.type === 'date'
                ? <DateInput className={inputClass} value={header.fields?.[f.id] ?? ''} onChange={v => setHField(f.id, v)} />
                : <input className={inputClass} placeholder={f.label} value={header.fields?.[f.id] ?? ''} onChange={e => setHField(f.id, e.target.value)} />}
            </div>
          ))}
        </div>
      </div>

      {/* Blanks in the form's paragraphs — typed here, printed in place of the dots */}
      {fillTexts.length > 0 && (
        <div className={cardClass}>
          <h2 className={cardTitleClass}>ข้อความในเอกสาร</h2>
          <div className="space-y-3">
            {fillTexts.map((t, i) => (
              <div key={i} className="whitespace-pre-line rounded-lg bg-stone-50 px-4 py-3 text-sm leading-[2.75] text-stone-700">
                {parseTemplate(t).map((p, j) => p.kind === 'text'
                  ? <span key={j}>{p.text}</span>
                  : p.field.type === 'auto'
                    ? <AutoChip key={j} field={p.field} value={autoValue(p.field.source, autoValues)} />
                    : <BlankInput key={j} field={p.field} value={header.fields?.[p.field.key] ?? ''} onChange={v => setHField(p.field.key, v)} />)}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Items — dynamic columns */}
      <div className={cardClass}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h2 className={cardTitleClass.replace('mb-4 ', '')}>{titles.items}</h2>
          <div className="flex flex-wrap items-center gap-2">
            {FEATURES.rowImport && hasColumns && (
              <>
                <button type="button" onClick={downloadTemplate} className={`${ui.btnSecondary} !px-3 !py-1.5 text-xs`}
                  title="ไฟล์ Excel ที่หัวคอลัมน์ตรงกับฟอร์มนี้">
                  <FileDown size={15} /> ดาวน์โหลดเทมเพลต
                </button>
                <button type="button" onClick={() => fileBox.current?.click()} className={`${ui.btnSecondary} !px-3 !py-1.5 text-xs`}
                  title="นำเข้าไฟล์ Excel (.xlsx) หรือ CSV — หรือก๊อปแถวจาก Excel แล้วกด Ctrl+V ในตาราง">
                  <FileUp size={15} /> นำเข้าไฟล์
                </button>
                <input ref={fileBox} type="file" accept=".xlsx,.csv" className="hidden" aria-label="เลือกไฟล์ Excel"
                  onChange={e => { onFile(e.target.files?.[0]); e.target.value = '' }} />
              </>
            )}
            <TextSizePicker value={textSize} onChange={v => onHeaderChange({ ...header, textSize: v })} />
          </div>
        </div>
        {!hasColumns ? (
          <div className="rounded-lg border border-dashed border-stone-300 bg-stone-50 px-4 py-8 text-center text-sm text-stone-500">
            ฟอร์มนี้ยังไม่ได้ตั้งค่าคอลัมน์<br />
            <span className="text-xs">ผู้ดูแลระบบต้องเพิ่มคอลัมน์ในหน้าแก้ไขฟอร์มก่อนจึงจะกรอกรายการได้</span>
          </div>
        ) : (
          <>
            <div ref={tableBox}>
            <div className="scroll-slim overflow-x-auto rounded-lg border border-stone-200 bg-white" onPaste={onTablePaste}>
              <table
                className={`table-fixed border-separate border-spacing-0 text-xs leading-[1.9]`}
                style={{ width: `${tablePx + spareLastPx}px`, zoom }}
              >
                <thead>
                  <tr>
                    {showSeq && <th style={{ width: seqPx }} className="border-b border-r border-stone-200 border-r-stone-100 bg-stone-50 px-1.5 py-2.5 text-center text-[11px] font-medium text-stone-500">#</th>}
                    {vcols.map((col, ci) => (
                      <th
                        key={col.key}
                        style={{ width: colPx[ci] }}
                        className={`whitespace-pre-line break-words border-b border-r border-stone-200 border-r-stone-100 bg-stone-50 px-2 py-2.5 text-[11px] font-medium text-stone-600 ${
                          isTextCol(col.type) ? 'text-left' : 'text-right'
                        }`}
                      >
                        {col.label}
                        {col.type === 'calc' && <span className="ml-1 text-[10px] font-normal text-stone-400">(คำนวณ)</span>}
                      </th>
                    ))}
                    {tickCols.map(t => (
                      <th key={t.key} style={{ width: tickPx(t) }} className="whitespace-pre-line border-b border-r border-stone-200 border-r-clay-100 bg-clay-50 px-1.5 py-2.5 text-center text-[11px] font-medium text-clay-700">
                        {t.label}
                      </th>
                    ))}
                    <th style={{ width: ACTION_COL_PX + spareLastPx }} className="border-b border-stone-200 bg-stone-50 px-1 py-2.5"></th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row, i) => (
                    <tr key={i} className="group transition-colors hover:bg-stone-50/70">
                      {showSeq && <td className={`border-b border-stone-100 ${COL_RULE} p-2 text-center text-stone-500`}>{i + 1}</td>}
                      {vcols.map((col, ci) => (
                        <td key={col.key} data-col={ci} className={`border-b border-stone-100 ${COL_RULE} p-1.5`}>
                          {col.type === 'calc' ? (
                            <div className="truncate px-1 text-right font-medium text-stone-900">
                              {rowHasNumbers(cols, row) ? fmt(Number(computed[i][col.key]) || 0) : ''}
                            </div>
                          ) : col.type === 'date' ? (
                            <DateInput
                              className={`w-full min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 leading-snug focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100`}
                              style={cellFont}
                              value={row[col.key] as string}
                              onChange={v => setCell(i, col.key, v)}
                            />
                          ) : col.type === 'number' ? (
                            <input
                              type="number"
                              placeholder="0"
                              className={`w-full min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 leading-snug text-right placeholder:text-stone-300 focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100`}
                              style={cellFont}
                              value={(row[col.key] ?? '') as string | number}
                              onChange={e => setCell(i, col.key, e.target.value === '' ? '' : Number(e.target.value))}
                            />
                          ) : col.type === 'select' ? (
                            <SelectMenu
                              ariaLabel={`${col.label.replace(/\s+/g, ' ')} รายการที่ ${i + 1}`}
                              className={`w-full min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 leading-snug focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100`}
                              style={cellFont}
                              value={(row[col.key] ?? '') as string}
                              onChange={v => setCell(i, col.key, v)}
                              options={[{ value: '', label: 'เลือก' }, ...[...new Set((col.options ?? []).filter(o => o.trim()))].map(o => ({ value: o, label: o }))]}
                            />
                          ) : (
                            <GrowTextarea
                              className={`w-full min-w-0 rounded-md border border-stone-200 bg-white px-2 py-1.5 leading-snug focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100`}
                              style={cellFont}
                              aria-label={`${col.label.replace(/\s+/g, ' ')} รายการที่ ${i + 1}`}
                              value={(row[col.key] ?? '') as string}
                              onChange={v => setCell(i, col.key, v)}
                            />
                          )}
                        </td>
                      ))}
                      {tickCols.map(t => {
                        if (!t.rate) {
                          return (
                            <td key={t.key} className={`border-b border-stone-100 ${COL_RULE} bg-clay-50/40 p-1 text-center`}>
                              <input
                                type="checkbox"
                                aria-label={`${t.label} รายการที่ ${i + 1}`}
                                checked={isRowTicked(row, t.key)}
                                onChange={e => setCell(i, t.key, e.target.checked ? TICK : UNTICK)}
                              />
                            </td>
                          )
                        }
                        // An older ticked line shows the document's rate, which is what it is withheld at.
                        const kind = t.rate
                        const rate = kind === 'disc' ? rowDiscRate(row)
                          : kind !== 'wht' ? rowRetRate(row)
                          : inTable || whtEachLine ? rowWhtRate(row) ?? (header.whtRate || 0)
                          : header.whtRate || 0   // every line at the document's rate
                        const choice = rateChoice(kind, i, rate)
                        return (
                          <td key={t.key} className={`border-b border-stone-100 ${COL_RULE} bg-clay-50/40 p-1 text-center`}>
                            <div className="flex flex-col items-center gap-1">
                              <SelectMenu
                                ariaLabel={`${t.label} รายการที่ ${i + 1}`}
                                className={`w-full rounded-md border border-stone-200 bg-white px-1.5 py-1 text-xs focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100 ${rate > 0 ? 'font-medium text-stone-900' : 'text-stone-500'}`}
                                value={choice}
                                options={[
                                  { value: '0', label: kind === 'disc' ? 'ไม่ลด' : 'ไม่หัก' },
                                  ...ratePresets(kind).map(r => ({ value: String(r), label: `${r}%` })),
                                  { value: 'other', label: kind === 'disc' ? 'อื่นๆ (%)' : 'อื่นๆ', short: 'อื่นๆ' },
                                  ...(kind === 'disc' ? [{ value: 'amount', label: 'จำนวนเงิน (บาท)', short: 'บาท' }] : []),
                                ]}
                                onChange={v => {
                                  setOtherRateRows(prev => {
                                    const next = new Set(prev)
                                    if (v === 'other') next.add(`${kind}:${i}`)
                                    else next.delete(`${kind}:${i}`)
                                    if (v === 'amount') next.add(`discAmt:${i}`)
                                    else next.delete(`discAmt:${i}`)
                                    return next
                                  })
                                  if (v === 'amount') setRowDiscAmount(i, 0)
                                  else if (v !== 'other') setRowRate(kind, i, Number(v))
                                }}
                              />
                              {choice === 'amount' ? (
                                <span className="flex w-full items-center gap-1 text-xs text-stone-500">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    step="0.01"
                                    autoFocus={!rowDiscAmount(row)}
                                    aria-label={`ส่วนลด รายการที่ ${i + 1} (บาท)`}
                                    className="w-full min-w-0 flex-1 rounded-md border border-stone-200 bg-white px-1.5 py-0.5 text-right text-xs focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100"
                                    value={rowDiscAmount(row) || ''}
                                    onChange={e => {
                                      const n = Number(e.target.value)
                                      setRowDiscAmount(i, Number.isFinite(n) && n > 0 ? n : 0)
                                    }}
                                  />
                                  <span className="shrink-0">บาท</span>
                                </span>
                              ) : rateAmount(kind, i, rate) > 0 && (
                                <span data-rate-amount className="text-xs font-medium tabular-nums text-brick-600">
                                  {formatMoney(rateAmount(kind, i, rate))}
                                </span>
                              )}
                              {kind === 'disc' && choice === 'amount' && rowDiscAmount(row) > 0 && lineDiscount(lineTaxBase(cols, row), row) < rowDiscAmount(row) && (
                                <span className="text-[11px] text-ochre-700">เกินยอดรายการ — ลดได้ {formatMoney(lineDiscount(lineTaxBase(cols, row), row))}</span>
                              )}
                              {choice === 'other' && (
                                <span className="flex items-center gap-0.5 text-xs text-stone-500">
                                  <input
                                    type="number"
                                    inputMode="decimal"
                                    min={0}
                                    max={100}
                                    step="0.01"
                                    autoFocus={rate === 0}
                                    aria-label={`อัตรา${t.label} รายการที่ ${i + 1} (%)`}
                                    className="w-12 rounded-md border border-stone-200 bg-white px-1 py-0.5 text-right text-xs focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100"
                                    value={rate > 0 ? rate : ''}
                                    onChange={e => {
                                      const n = Number(e.target.value)
                                      setRowRate(kind, i, Number.isFinite(n) && n > 0 ? Math.min(n, 100) : 0)
                                    }}
                                  />
                                  %
                                </span>
                              )}
                            </div>
                          </td>
                        )
                      })}
                      <td className="border-b border-stone-100 px-1 py-1.5 text-right">
                        {/* quiet until the row is pointed at, so a long table is not a column of red bins */}
                        <button
                          type="button"
                          title="ลบรายการ"
                          aria-label="ลบรายการ"
                          onClick={() => onItemsChange(items.filter((_, x) => x !== i))}
                          style={{ zoom: 1 / zoom }}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-md text-stone-400 transition-colors hover:bg-rose-50 hover:text-brick-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-clay-600/30 group-hover:text-stone-600"
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                  {/* A new line is added right under the last one */}
                  <tr>
                    <td colSpan={(showSeq ? 1 : 0) + vcols.length + tickCols.length + 1} className="border-b border-stone-200 p-1.5">
                      <button
                        type="button"
                        style={{ zoom: 1 / zoom }}
                        className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm font-medium text-clay-700 transition-colors hover:bg-clay-50"
                        onClick={() => {
                          // A table withholding every line at one rate gives the new line that rate too.
                          const all = inTable || (whtByRow && whtEachLine) ? tableWht(items, header.whtRate || 0) : null
                          const fresh = all?.kind === 'all' ? { ...emptyRow(cols), [ROW_WHT_RATE_KEY]: all.rate } : emptyRow(cols)
                          onItemsChange([...items, fresh])
                        }}
                      >
                        <Plus size={16} /> เพิ่มรายการ
                      </button>
                    </td>
                  </tr>
                  {/* Totals row */}
                  <tr className="bg-stone-50 font-semibold text-stone-900">
                    {showSeq && <td className={`${COL_RULE} px-2.5 py-2.5`}></td>}
                    {vcols.map((col, idx) => (
                      <td key={col.key} className={`${COL_RULE} px-2.5 py-2.5 ${isTextCol(col.type) ? 'text-left' : 'text-right'}`}>
                        {idx === 0 ? 'รวม' : isTextCol(col.type) ? '' : fmt(columnTotals[col.key] ?? 0)}
                      </td>
                    ))}
                    {tickCols.map(t => <td key={t.key} className={`${COL_RULE} bg-clay-50/40`}></td>)}
                    <td></td>
                  </tr>
                </tbody>
              </table>
            </div>
            </div>
          </>
        )}
      </div>

      {importing && (
        <ImportRowsModal columns={cols} result={importing} hasRows={typedRows.length > 0}
          onConfirm={putRows} onClose={() => setImporting(null)} />
      )}

      {/* Taxes and the total — see TaxPanel */}
      {hasColumns && (
        <TaxPanel header={header} onHeaderChange={onHeaderChange} items={items} onItemsChange={onItemsChange}
          cols={cols} tax={tax} bases={bases} taxedAgain={taxedAgain} whtInTable={inTable} />
      )}
    </div>
  )
}
