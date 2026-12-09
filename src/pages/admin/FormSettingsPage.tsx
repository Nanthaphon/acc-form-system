import { uiAlert, uiConfirm } from '../../components/dialog/dialogService'
import { dbErrorMessage } from '../../shared/dbError'
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useBlocker, useNavigate, useParams } from 'react-router-dom'
import { ChevronDown, ChevronUp, Eye, Pencil, Plus, Save, SlidersHorizontal, Trash2, X } from 'lucide-react'
import type { Company, FormSettings, FormColumn, ColumnType, CalcDef, ExpenseHeader, ExpenseRow, AccessGroup, SignatureBlock, HeaderField } from '../../types/schema'
import { EXPENSE_CLAIM_DEFAULTS, calcOperands, formSignatureBlocks, formAccessGroups, MAX_SIGNATURE_BLOCKS, DEFAULT_REQUESTER_TITLE, DEFAULT_ITEMS_TITLE, SEQ_COLUMN_WIDTH, seqColumnWidth, showSeqColumn, isTextCol } from '../../types/schema'
import ExpenseClaimPreview from '../../features/expense-claim/ExpenseClaimPreview'
import { mmToPct, printWidthsMm, wholePctWidth, PRINT_TABLE_MM } from '../../features/expense-claim/calc'
import { columnAmountWordsMode } from '../../features/expense-claim/summary'
import PercentWidthInput from '../../components/PercentWidthInput'
import MultiSelect from '../../components/MultiSelect'
import { ui, PageHeader, Badge } from '../../components/ui'
import { getFormSettings, updateFormSettings } from '../../data/formSettings'
import { listCompanies, updateCompanyFormCodePrefix, updateCompanyLogo } from '../../data/companies'
import { resolveFormCode, usesCompanyFormCode } from '../../shared/formCode'
import TemplateTextarea from '../../components/TemplateTextarea'
import GrowTextarea from '../../components/GrowTextarea'
import { listAccessGroups } from '../../data/accessGroups'

// Page-local extras on top of the shared `ui` tokens.
// Neutral square icon button (same look as ActionIconButton) — a plain <button> so it can be disabled.
const iconBtn = 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-stone-900 shadow-sm ring-1 ring-stone-200/80 transition hover:bg-stone-50 disabled:opacity-40'
// Compact dashed "add" button for nested panels (calc operands, dropdown options, chips).
const btnDashedSm = 'inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-stone-300 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-600 hover:border-clay-400 hover:text-clay-600'
// Nested panel inside a card (one column's settings, one company's logo).
const subCard = 'rounded-xl border border-stone-200 bg-white p-4'
const subPanel = 'rounded-lg bg-stone-50 p-3'

const OP_LABELS: Record<CalcDef['op'], string> = {
  multiply: '× คูณ', subtract: '− ลบ', add: '+ บวก', divide: '÷ หาร', percent: '% ร้อยละ',
  whtRow: '% หัก ณ ที่จ่ายตามที่เลือกในรายการ',
}
const OP_SYMBOL: Record<CalcDef['op'], string> = {
  multiply: '×', subtract: '−', add: '+', divide: '÷', percent: '%', whtRow: '%',
}
// Worked out from one column rather than a list of them.
const ONE_OPERAND: CalcDef['op'][] = ['percent', 'whtRow']

const MAX_VISIBLE = 12

function newColumnKey(existing: FormColumn[]): string {
  let n = existing.length + 1
  const keys = new Set(existing.map(c => c.key))
  while (keys.has(`col${n}`)) n++
  return `col${n}`
}

// Sample row for the preview (text -> 'ตัวอย่าง', number -> 100; calc columns compute from these).
function sampleRow(cols: FormColumn[]): ExpenseRow {
  const r: ExpenseRow = {}
  for (const c of cols) {
    if (c.type === 'number') r[c.key] = 100
    else if (c.type === 'text') r[c.key] = 'ตัวอย่าง'
    else if (c.type === 'date') r[c.key] = '2026-01-01'
    else if (c.type === 'select') r[c.key] = c.options?.find(o => o.trim()) ?? 'ตัวอย่าง'
  }
  return r
}

// What a setting is called on this screen, so one the database cannot store
// yet can be named rather than reported as a column of a table nobody sees.
const SETTING_NAMES: Record<string, string> = {
  companyFormCode: 'รหัสฟอร์มตามบริษัท',
  showSeq: 'การติ๊กแสดง/ไม่แสดงคอลัมน์ลำดับ',
  seqWidth: 'ความกว้างคอลัมน์ลำดับ',
  columns: 'คอลัมน์ตาราง',
  signatureBlocks: 'ช่องลายเซ็น',
  headerFields: 'ช่องเพิ่มเติมเหนือตาราง',
  introText: 'ข้อความเหนือตาราง',
  bodyText: 'ข้อความใต้ตาราง',
  showRequester: 'ส่วนข้อมูลผู้เบิก',
  showAmountWords: 'กล่องจำนวนเงินเป็นตัวหนังสือ',
  requesterTitle: 'หัวข้อส่วนผู้เบิก',
  itemsTitle: 'หัวข้อส่วนรายการ',
  active: 'สถานะเปิด/ปิดฟอร์ม',
}
const settingName = (column: string): string => SETTING_NAMES[column] ?? column

// A settings card that folds away. The summary line says what is inside, so the
// page reads as a short list of what this form has and only the part being
// edited needs to be open. Interactive controls belong in the body, never in
// the summary — a click there would toggle the card.
function Section({ title, summary, defaultOpen, children }: {
  title: string; summary?: string; defaultOpen?: boolean; children: ReactNode
}) {
  return (
    <details className={`${ui.card} group`} open={defaultOpen}>
      <summary className="flex cursor-pointer list-none items-center gap-3">
        <ChevronDown size={18} className="shrink-0 text-stone-400 transition-transform group-open:rotate-180" />
        <h2 className={`${ui.cardTitle} shrink-0`}>{title}</h2>
        {summary && <span className="min-w-0 flex-1 truncate text-right text-xs text-stone-500">{summary}</span>}
      </summary>
      <div className="mt-4">{children}</div>
    </details>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <label className={ui.label}>{label}</label>
      {children}
    </div>
  )
}

export default function FormSettingsPage() {
  const nav = useNavigate()
  const { formType = 'expense-claim' } = useParams()
  const [settings, setSettings] = useState<FormSettings>(EXPENSE_CLAIM_DEFAULTS)
  const [companies, setCompanies] = useState<Company[]>([])
  const [savingCompanyPrefix, setSavingCompanyPrefix] = useState(false)
  const [groups, setGroups] = useState<AccessGroup[]>([])
  const [saving, setSaving] = useState(false)
  const [showPreview, setShowPreview] = useState(false)
  const [loaded, setLoaded] = useState(false)
  // The form as last loaded or saved, to tell whether anything on screen is
  // still unsaved. Taken from the settings the next render holds (snapNext).
  const [savedSnap, setSavedSnap] = useState<string | null>(null)
  const snapNext = useRef(false)

  function loadCompanies() { listCompanies(true).then(setCompanies) } // logos are edited here
  useEffect(() => {
    setLoaded(false)
    getFormSettings(formType)
      .then(s => {
        // Widths are whole percent; one saved with a decimal is cut down here.
        snapNext.current = true
        setSettings({
          ...s,
          seqWidth: s.seqWidth ? wholePctWidth(s.seqWidth) ?? null : s.seqWidth,
          columns: s.columns.map(c => c.width ? { ...c, width: wholePctWidth(c.width) } : c),
        })
        setLoaded(true)
      })
      .catch(e => uiAlert(dbErrorMessage(e), { title: 'โหลดฟอร์มไม่สำเร็จ' }))
    loadCompanies()
    listAccessGroups().then(setGroups)
  }, [formType])

  useEffect(() => {
    if (!snapNext.current) return
    snapNext.current = false
    setSavedSnap(JSON.stringify(settings))
  }, [settings])
  const dirty = loaded && savedSnap !== null && JSON.stringify(settings) !== savedSnap

  // Leaving with edits unsaved asks first — by a link inside the app, or by
  // closing / reloading the tab.
  const blocker = useBlocker(({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname)
  useEffect(() => {
    if (blocker.state !== 'blocked') return
    uiConfirm('การแก้ไขที่ยังไม่บันทึกจะหายไป', { title: 'ออกจากหน้านี้โดยไม่บันทึก?', tone: 'danger', confirmText: 'ออกโดยไม่บันทึก', cancelText: 'อยู่ต่อ' })
      .then(leave => (leave ? blocker.proceed() : blocker.reset()))
  }, [blocker])
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function setField<K extends keyof FormSettings>(key: K, value: FormSettings[K]) {
    setSettings(s => ({ ...s, [key]: value }))
  }

  // ----- categories -----
  function setCategory(idx: number, value: string) { setSettings(s => ({ ...s, categories: s.categories.map((c, i) => i === idx ? value : c) })) }
  function removeCategory(idx: number) { setSettings(s => ({ ...s, categories: s.categories.filter((_, i) => i !== idx) })) }
  function addCategory() { setSettings(s => ({ ...s, categories: [...s.categories, ''] })) }

  // ----- notes -----
  function setNote(idx: number, value: string) { setSettings(s => ({ ...s, notes: s.notes.map((n, i) => i === idx ? value : n) })) }
  function removeNote(idx: number) { setSettings(s => ({ ...s, notes: s.notes.filter((_, i) => i !== idx) })) }
  function addNote() { setSettings(s => ({ ...s, notes: [...s.notes, ''] })) }

  // ----- custom header fields -----
  const headerFields = (): HeaderField[] => settings.headerFields ?? []
  function setHeaderFields(fs: HeaderField[]) { setSettings(s => ({ ...s, headerFields: fs })) }
  function addHeaderField() { setHeaderFields([...headerFields(), { id: crypto.randomUUID(), label: 'ช่องใหม่', type: 'text' }]) }
  function setHFieldLabel(idx: number, label: string) { setHeaderFields(headerFields().map((f, i) => i === idx ? { ...f, label } : f)) }
  function setHFieldType(idx: number, type: HeaderField['type']) { setHeaderFields(headerFields().map((f, i) => i === idx ? { ...f, type } : f)) }
  function removeHeaderField(idx: number) { setHeaderFields(headerFields().filter((_, i) => i !== idx)) }
  function moveHeaderField(idx: number, dir: -1 | 1) {
    const a = [...headerFields()]; const j = idx + dir
    if (j < 0 || j >= a.length) return
    ;[a[idx], a[j]] = [a[j], a[idx]]; setHeaderFields(a)
  }

  // ----- access groups (a form may be shown to several) -----
  const selectedGroups = formAccessGroups(settings)
  const setAccessGroups = (next: string[]) => setSettings(s => ({ ...s, accessGroups: next, accessGroup: null }))

  // ----- signature blocks -----
  const sigBlocks =(): SignatureBlock[] => formSignatureBlocks(settings)
  function setSigBlocks(blocks: SignatureBlock[]) { setSettings(s => ({ ...s, signatureBlocks: blocks })) }
  function addSigBlock() {
    const b = sigBlocks()
    if (b.length >= MAX_SIGNATURE_BLOCKS) { uiAlert(`ช่องลายเซ็นได้ไม่เกิน ${MAX_SIGNATURE_BLOCKS} ช่อง`); return }
    setSigBlocks([...b, { id: crypto.randomUUID(), label: 'ตำแหน่งใหม่' }])
  }
  function setSigLabel(idx: number, label: string) { setSigBlocks(sigBlocks().map((b, i) => i === idx ? { ...b, label } : b)) }
  function removeSigBlock(idx: number) { setSigBlocks(sigBlocks().filter((_, i) => i !== idx)) }
  function moveSigBlock(idx: number, dir: -1 | 1) {
    const b = [...sigBlocks()]; const j = idx + dir
    if (j < 0 || j >= b.length) return
    ;[b[idx], b[j]] = [b[j], b[idx]]; setSigBlocks(b)
  }

  // ----- columns -----
  function setColumns(cols: FormColumn[]) { setSettings(s => ({ ...s, columns: cols })) }
  function patchColumn(idx: number, patch: Partial<FormColumn>) {
    setColumns(settings.columns.map((c, i) => i === idx ? { ...c, ...patch } : c))
  }
  function changeType(idx: number, type: ColumnType) {
    const col = settings.columns[idx]
    if (type === 'calc') {
      const others = settings.columns.filter((c, i) => i !== idx && (c.type === 'number' || c.type === 'calc'))
      const legacyOps = col.calc ? calcOperands(col.calc) : []
      const operands = legacyOps.length >= 2 ? legacyOps : [others[0]?.key, others[1]?.key].filter((x): x is string => !!x)
      patchColumn(idx, { type, calc: col.calc ?? { op: 'multiply', operands } })
    } else if (type === 'select') {
      patchColumn(idx, { type, calc: undefined, options: col.options?.length ? col.options : [''] })
    } else {
      patchColumn(idx, { type, calc: undefined })
    }
  }

  // ----- select options -----
  function setOption(idx: number, optIdx: number, value: string) {
    const opts = [...(settings.columns[idx].options ?? [])]; opts[optIdx] = value
    patchColumn(idx, { options: opts })
  }
  function addOption(idx: number) { patchColumn(idx, { options: [...(settings.columns[idx].options ?? []), ''] }) }
  function removeOption(idx: number, optIdx: number) {
    patchColumn(idx, { options: (settings.columns[idx].options ?? []).filter((_, i) => i !== optIdx) })
  }
  function patchCalc(idx: number, patch: Partial<CalcDef>) {
    const col = settings.columns[idx]
    const calc: CalcDef = { op: 'multiply', a: '', ...col.calc, ...patch }
    patchColumn(idx, { calc })
  }
  // Switch the calc operator, initializing operands sensibly:
  // - to percent: collapse to a single operand (from existing operands/a, or the first other column)
  // - to multiply/add/subtract: reuse existing operands (>=2) if present, else the first two other columns
  function changeOp(idx: number, op: CalcDef['op']) {
    const col = settings.columns[idx]
    const others = settings.columns.filter((c, i) => i !== idx && (c.type === 'number' || c.type === 'calc'))
    if (ONE_OPERAND.includes(op)) {
      const existing = col.calc ? calcOperands(col.calc) : []
      const a = existing[0] ?? others[0]?.key ?? ''
      patchColumn(idx, { calc: op === 'percent' ? { op, a, percent: col.calc?.percent ?? 0 } : { op, a } })
    } else {
      const legacyOps = col.calc ? calcOperands(col.calc) : []
      const operands = legacyOps.length >= 2 ? legacyOps : [others[0]?.key, others[1]?.key].filter((x): x is string => !!x)
      patchColumn(idx, { calc: { op, operands } })
    }
  }
  function setOperand(idx: number, opIdx: number, value: string) {
    const col = settings.columns[idx]
    const ops = col.calc ? [...calcOperands(col.calc)] : []
    ops[opIdx] = value
    patchColumn(idx, { calc: { ...(col.calc as CalcDef), operands: ops } })
  }
  function addOperand(idx: number) {
    const col = settings.columns[idx]
    const others = settings.columns.filter((c, i) => i !== idx && (c.type === 'number' || c.type === 'calc'))
    const ops = col.calc ? [...calcOperands(col.calc)] : []
    const unused = others.find(o => !ops.includes(o.key))?.key ?? others[0]?.key ?? ''
    ops.push(unused)
    patchColumn(idx, { calc: { ...(col.calc as CalcDef), operands: ops } })
  }
  function removeOperand(idx: number, opIdx: number) {
    const col = settings.columns[idx]
    const ops = col.calc ? [...calcOperands(col.calc)] : []
    if (ops.length <= 2) return
    ops.splice(opIdx, 1)
    patchColumn(idx, { calc: { ...(col.calc as CalcDef), operands: ops } })
  }
  function insertColumnAt(pos: number) {
    const cols = [...settings.columns]
    // If 12 columns are already visible, add the new one hidden so we never exceed 12 visible.
    const atMaxVisible = cols.filter(c => !c.hidden).length >= MAX_VISIBLE
    cols.splice(pos, 0, { key: newColumnKey(cols), label: 'คอลัมน์ใหม่', type: 'text', hidden: atMaxVisible || undefined })
    setColumns(cols)
  }
  function toggleVisible(idx: number) {
    const col = settings.columns[idx]
    if (col.hidden) {
      // Making it visible — enforce the max.
      if (settings.columns.filter(c => !c.hidden).length >= MAX_VISIBLE) {
        uiAlert('แสดงได้ไม่เกิน 12 คอลัมน์')
        return
      }
      patchColumn(idx, { hidden: false })
    } else {
      patchColumn(idx, { hidden: true })
    }
  }
  // "วันทำงาน × วันละ" is the shape nearly every one of these forms needs, and
  // writing it by hand means adding a column, switching its type and picking two
  // operands. One button does the lot, from the last two numeric columns.
  function addMultiplyColumn() {
    const numeric = settings.columns.filter(c => !isTextCol(c.type) && !c.hidden)
    const a = numeric[numeric.length - 2]
    const b = numeric[numeric.length - 1]
    if (!a || !b) {
      uiAlert('ต้องมีคอลัมน์ตัวเลขอย่างน้อย 2 คอลัมน์ก่อน จึงจะสร้างคอลัมน์คูณได้', { title: 'ยังสร้างไม่ได้' })
      return
    }
    setColumns([...settings.columns, {
      key: newColumnKey(settings.columns),
      label: `${a.label} × ${b.label}`,
      type: 'calc',
      calc: { op: 'multiply', operands: [a.key, b.key] },
    }])
  }

  // Exactly one column is the document total; marking one clears the rest.
  function setTotalColumn(idx: number) {
    setColumns(settings.columns.map((c, i) => (
      i === idx ? { ...c, isTotal: true } : c.isTotal ? { ...c, isTotal: false } : c
    )))
  }
  // A formula pointing at a column that was deleted, retyped or never chosen
  // quietly computes 0 — the admin has to be told.
  function brokenOperands(col: FormColumn): string[] {
    if (col.type !== 'calc' || !col.calc) return []
    return calcOperands(col.calc).filter(k => !k || !settings.columns.some(c => c.key === k && !isTextCol(c.type)))
  }

  function removeColumn(idx: number) { setColumns(settings.columns.filter((_, i) => i !== idx)) }
  function moveColumn(idx: number, dir: -1 | 1) {
    const j = idx + dir
    if (j < 0 || j >= settings.columns.length) return
    const cols = [...settings.columns]
    ;[cols[idx], cols[j]] = [cols[j], cols[idx]]
    setColumns(cols)
  }

  async function save() {
    // Saving what is on screen before the form arrived would write the built-in
    // defaults over the real configuration.
    if (!loaded) { uiAlert('ยังโหลดฟอร์มนี้ไม่สำเร็จ — รีเฟรชหน้าก่อนบันทึก', { title: 'บันทึกไม่ได้' }); return }
    if (usesCompanyFormCode(settings) && !/^[A-Z]/i.test(settings.formCode.trim())) {
      uiAlert('รหัสฟอร์มตามบริษัทต้องขึ้นต้นด้วยตัวอักษรภาษาอังกฤษ เช่น GAC-6704-002', { title: 'บันทึกไม่ได้' })
      return
    }
    if (widthsOver) {
      uiAlert(`ความกว้างคอลัมน์รวม ${mmToPct(setWidthMm)}% เกิน 100% — ลดช่องที่เป็นสีแดงให้รวมไม่เกิน 100% ก่อนบันทึก`, { title: 'บันทึกไม่ได้' })
      return
    }
    setSaving(true)
    try {
      const skipped = await updateFormSettings({
        ...settings, formType,
        // `undefined` disappears in JSON and the column keeps its old value, so an
        // emptied width has to be sent as an explicit null.
        seqWidth: settings.seqWidth ?? null,
        // Always write the multi-group list and clear the legacy single field,
        // otherwise un-ticking every group would fall back to the old value.
        accessGroups: selectedGroups, accessGroup: null,
        // Drop the retired per-block `online` flag from saved configs.
        signatureBlocks: settings.signatureBlocks?.map(({ id, label }) => ({ id, label })),
      })
      // Until the database is updated it can hold only one group per form.
      const firstGroupOnly = skipped.includes('accessGroups') && selectedGroups.length > 1
      // Anything else the database has no column for was dropped on the way.
      // Saying "บันทึกฟอร์มแล้ว" anyway is how a setting could be ticked, saved
      // and found untouched the next time the form was opened.
      const unsaved = skipped.filter(c => c !== 'accessGroups').map(settingName)
      if (unsaved.length) {
        uiAlert(
          `บันทึกฟอร์มแล้ว แต่ยังเก็บค่านี้ไม่ได้: ${unsaved.join(' · ')}\n`
          + 'ฐานข้อมูลยังไม่มีช่องสำหรับเก็บ — ค่าที่ตั้งไว้จะกลับไปเป็นค่าเดิมเมื่อเปิดฟอร์มนี้อีกครั้ง '
          + 'แจ้งผู้ดูแลระบบให้รันสคริปต์อัปเดตฐานข้อมูลในโฟลเดอร์ supabase ก่อน แล้วบันทึกใหม่อีกครั้ง',
          { title: 'บันทึกแล้ว แต่บางค่ายังไม่ถูกเก็บ' },
        )
      } else {
        uiAlert(
          firstGroupOnly ? 'ตอนนี้ฐานข้อมูลเก็บกลุ่มได้กลุ่มเดียว จึงบันทึกเฉพาะกลุ่มแรก — เมื่ออัปเดตฐานข้อมูลแล้วจะเลือกได้หลายกลุ่ม' : 'บันทึกฟอร์มแล้ว',
          { tone: 'success', title: firstGroupOnly ? 'บันทึกแล้ว' : undefined },
        )
      }
      if (firstGroupOnly) { snapNext.current = true; setAccessGroups(selectedGroups.slice(0, 1)) }
      else setSavedSnap(JSON.stringify(settings))
    } catch (e) {
      uiAlert(dbErrorMessage(e), { title: 'บันทึกไม่สำเร็จ' })
    } finally {
      setSaving(false)
    }
  }

  async function onLogoPick(company: Company, file: File | undefined) {
    if (!file) return
    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = String(reader.result)
      if (dataUrl.length > 400000) { uiAlert('ไฟล์ใหญ่เกินไป แนะนำโลโก้เล็กกว่า ~300KB'); return }
      try { await updateCompanyLogo(company.id, dataUrl); loadCompanies() }
      catch { uiAlert('อัปโหลดโลโก้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง') }
    }
    reader.readAsDataURL(file)
  }
  async function removeLogo(company: Company) {
    try { await updateCompanyLogo(company.id, null); loadCompanies() }
    catch { uiAlert('ลบโลโก้ไม่สำเร็จ กรุณาลองใหม่อีกครั้ง') }
  }
  async function saveCompanyPrefix(company: Company, value: string) {
    const formCodePrefix = value.trim().toUpperCase() || null
    if ((company.formCodePrefix ?? null) === formCodePrefix || savingCompanyPrefix) return
    setSavingCompanyPrefix(true)
    try {
      await updateCompanyFormCodePrefix(company.id, formCodePrefix)
      setCompanies(list => list.map(c => c.id === company.id ? { ...c, formCodePrefix } : c))
      uiAlert('บันทึกอักษรนำของบริษัทแล้ว', { tone: 'success' })
    } catch (e) {
      uiAlert(dbErrorMessage(e), { title: 'บันทึกอักษรนำไม่สำเร็จ' })
    } finally {
      setSavingCompanyPrefix(false)
    }
  }

  const columns = settings.columns
  const hasColumnAmountWords = columns.some(col => columnAmountWordsMode(col))
  const visibleCount = columns.filter(c => !c.hidden).length
  const showSeq = showSeqColumn(settings)
  // Widths are set as shares of the table (100% = the whole sheet), kept as
  // millimetres: what is set is used as typed and only the leftover is shared
  // out, so the admin needs to see how much of the 100% is spoken for.
  const setWidthMm = (showSeq ? seqColumnWidth(settings) : 0)
    + columns.filter(c => !c.hidden).reduce((sum, c) => sum + (c.width ?? 0), 0)
  // The widths may not add up to more than the table. Each box is told what is
  // left for it — 100% less every other width that counts — and a form saved
  // over it before the rule is marked until it is brought down.
  const widthsOver = setWidthMm > PRINT_TABLE_MM + 0.2
  const roomPct = (ownMm: number) => ((PRINT_TABLE_MM - (setWidthMm - ownMm)) * 100) / PRINT_TABLE_MM
  // What is left of the 100%, and what each column left blank will get of it —
  // the share the sheet actually prints it at.
  const usedPct = mmToPct(setWidthMm)
  const leftPct = Math.max(0, 100 - usedPct)
  const visibleCols = columns.filter(c => !c.hidden)
  const printedMm = printWidthsMm(showSeq ? seqColumnWidth(settings) : 0, visibleCols.map(c => c.width)).cols
  const autoPct = (col: FormColumn) => { const k = visibleCols.indexOf(col); return k >= 0 && !col.width ? mmToPct(printedMm[k]) : null }
  const brokenCount = columns.filter(c => brokenOperands(c).length > 0).length
  const previewCompany = companies[0] ?? null
  const previewHeader: ExpenseHeader = {
    subject: settings.subject, categories: settings.categories.slice(0, 1),
    companyId: previewCompany?.id ?? '', firstName: 'สมชาย', lastName: 'ใจดี', position: 'พนักงาน', job: 'ตัวอย่าง',
  }
  const previewItems: ExpenseRow[] = [sampleRow(columns), sampleRow(columns)]

  // One-line descriptions on the folded cards, so the page says what this form
  // already has without opening anything.
  const groupsSummary = selectedGroups.length === 0
    ? 'ทุกคน'
    : selectedGroups.map(id => groups.find(g => g.id === id)?.name ?? id).join(', ')
  const textSummary = [settings.introText?.trim() && 'เหนือตาราง', settings.bodyText?.trim() && 'ใต้ตาราง']
    .filter(Boolean).join(' · ') || 'ไม่มีข้อความ'

  return (
    <div className="space-y-3">
      {/* Stays on screen while scrolling a long form, so saving is always one click away. */}
      <div className="sticky top-0 z-20 -mt-2 bg-sand-50 pt-2">
        <PageHeader
          icon={<SlidersHorizontal size={20} />}
          title={`แก้ไขฟอร์ม — ${settings.name || settings.title}`}
          onBack={() => nav(settings.groupId ? `/group/${settings.groupId}` : '/')}
          actions={<>
            <button className={ui.btnSecondary} onClick={() => setShowPreview(p => !p)}>
              {showPreview ? <><Pencil size={16} /> กลับไปแก้ไข</> : <><Eye size={16} /> ดูตัวอย่าง</>}
            </button>
            {dirty && (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-medium text-ochre-700" role="status">
                <span className="h-2 w-2 rounded-full bg-ochre-500" /> ยังไม่บันทึก
              </span>
            )}
            <button className={ui.btnPrimary} onClick={save} disabled={saving}>
              <Save size={16} /> บันทึกฟอร์ม
            </button>
          </>}
        />
      </div>

      {showPreview && (
        <div className="scroll-slim overflow-x-auto rounded-xl border border-stone-200 bg-stone-50 p-4">
          <ExpenseClaimPreview company={previewCompany} header={previewHeader} items={previewItems} docNumber="" settings={{ ...settings, formCode: resolveFormCode(settings, previewCompany) ?? '' }} createdAt={Date.now()} />
        </div>
      )}

      {!showPreview && (
      <div className="space-y-3">

      <Section title="ข้อมูลทั่วไป" summary={`${settings.formCode || 'ไม่มีรหัสฟอร์ม'} · เห็นได้: ${groupsSummary}`} defaultOpen>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="ชื่อบนเอกสาร">
            <input className={ui.input} value={settings.title} onChange={e => setField('title', e.target.value)} />
          </Field>
          <Field label="รหัสฟอร์ม">
            <input className={ui.input} value={settings.formCode} onChange={e => setField('formCode', e.target.value)} />
          </Field>
          <Field label="เรื่อง">
            <input className={ui.input} value={settings.subject} onChange={e => setField('subject', e.target.value)} />
          </Field>
          <Field label="เรียน">
            <input className={ui.input} value={settings.attention} onChange={e => setField('attention', e.target.value)} />
          </Field>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700 sm:col-span-2 lg:col-span-4">
            <input type="checkbox" checked={usesCompanyFormCode(settings)} onChange={e => setField('companyFormCode', e.target.checked)} />
            เปลี่ยนอักษรตัวแรกของรหัสฟอร์มตามหัวบริษัท
          </label>
          <div className="sm:col-span-2">
            <Field label="กลุ่มที่เห็นฟอร์มนี้">
              {groups.length === 0 ? (
                <p className="py-2.5 text-sm text-stone-400">ทุกคน · ยังไม่มีกลุ่ม</p>
              ) : (
                <MultiSelect
                  options={groups.map(g => ({ value: g.id, label: g.name }))}
                  value={selectedGroups}
                  onChange={setAccessGroups}
                  placeholder="ทุกคน"
                  searchPlaceholder="ค้นหากลุ่ม…"
                  emptyText="ไม่พบกลุ่มที่ค้นหา"
                />
              )}
            </Field>
          </div>
        </div>
      </Section>

      <Section title="หน้ากรอกของพนักงาน" summary={`${settings.requesterTitle || DEFAULT_REQUESTER_TITLE} · ${settings.itemsTitle || DEFAULT_ITEMS_TITLE} · ช่องเพิ่มเติม ${headerFields().length}`}>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="ชื่อหัวข้อส่วนบน">
            <input
              className={ui.input}
              placeholder={DEFAULT_REQUESTER_TITLE}
              value={settings.requesterTitle ?? ''}
              onChange={e => setField('requesterTitle', e.target.value)}
            />
          </Field>
          <Field label="ชื่อหัวข้อส่วนตาราง">
            <input
              className={ui.input}
              placeholder={DEFAULT_ITEMS_TITLE}
              value={settings.itemsTitle ?? ''}
              onChange={e => setField('itemsTitle', e.target.value)}
            />
          </Field>
        </div>

        <div className="mt-5 border-t border-stone-100 pt-4">
          <span className="text-xs font-medium text-stone-500">ช่องกรอกเพิ่มเติม (ใต้ชื่อผู้เบิก)</span>
          {headerFields().length > 0 && (
            <div className="mt-2 space-y-2">
              {headerFields().map((f, i) => (
                <div key={f.id} className="flex flex-wrap items-center gap-2">
                  <input className={`${ui.inputSm} min-w-[160px] flex-1`} value={f.label} placeholder="ชื่อช่อง" onChange={e => setHFieldLabel(i, e.target.value)} />
                  <select className={ui.inputSm} value={f.type} onChange={e => setHFieldType(i, e.target.value as HeaderField['type'])}>
                    <option value="text">ข้อความ</option>
                    <option value="date">วันที่</option>
                  </select>
                  <button className={iconBtn} onClick={() => moveHeaderField(i, -1)} disabled={i === 0} title="เลื่อนขึ้น"><ChevronUp size={16} /></button>
                  <button className={iconBtn} onClick={() => moveHeaderField(i, 1)} disabled={i === headerFields().length - 1} title="เลื่อนลง"><ChevronDown size={16} /></button>
                  <button className={iconBtn} onClick={() => removeHeaderField(i)} title="ลบช่อง"><Trash2 size={16} /></button>
                </div>
              ))}
            </div>
          )}
          <button className={`${btnDashedSm} mt-2`} onClick={addHeaderField}><Plus size={14} /> เพิ่มช่อง</button>
        </div>
      </Section>

      <Section title="คอลัมน์ตาราง" summary={`${columns.length} คอลัมน์ · แสดง ${visibleCount}/${MAX_VISIBLE} · กว้างรวม ${usedPct}%/100%${widthsOver ? '' : ` · เหลือ ${leftPct}%`}`} defaultOpen>
        {/* How much of the 100% the widths take, and what is left to give. */}
        <div className="mb-3 flex flex-wrap items-center gap-3">
          <div className="h-2 w-48 overflow-hidden rounded-full bg-stone-100" aria-hidden>
            <div className={`h-full rounded-full ${widthsOver ? 'bg-brick-600' : 'bg-clay-600'}`} style={{ width: `${Math.min(100, usedPct)}%` }} />
          </div>
          {widthsOver ? (
            <p role="alert" className="text-xs font-medium text-brick-600">ความกว้างรวม {usedPct}% เกิน 100% — ลดช่องที่เป็นสีแดงให้รวมไม่เกิน 100%</p>
          ) : (
            <p className="text-xs text-stone-600">
              ใช้ไป {usedPct}% · <span className="font-semibold text-clay-700">เหลือ {leftPct}%</span>

            </p>
          )}
        </div>
        {brokenCount > 0 && <p role="alert" className="mb-3 text-xs font-medium text-brick-600">มีสูตรที่อ้างคอลัมน์ไม่ครบ {brokenCount} คอลัมน์</p>}
        {/* The table's heading at the widths it prints — each column's share shown
            under its name, so a width is checked by eye rather than by sums. */}
        <div className="scroll-slim overflow-x-auto rounded-lg border border-stone-200">
          <table className="w-full table-fixed text-left text-[11px]">
            <thead>
              <tr className={ui.thead}>
                {showSeq && (
                  <th className="border-r border-stone-100 px-2 py-1.5 align-top font-medium text-stone-500" style={{ width: `${(seqColumnWidth(settings) * 100) / PRINT_TABLE_MM}%` }}>
                    ลำดับ
                    <span className="block font-normal tabular-nums text-stone-500">{mmToPct(seqColumnWidth(settings))}%</span>
                  </th>
                )}
                {visibleCols.map((c, k) => (
                  <th key={c.key} className="whitespace-pre-line border-r border-stone-100 px-2 py-1.5 align-top font-semibold text-stone-900 last:border-r-0" style={{ width: `${(printedMm[k] * 100) / PRINT_TABLE_MM}%` }}>
                    {c.label || <span className="font-normal text-stone-500">(ไม่มีชื่อ)</span>}
                    {c.type === 'calc' && <span className="ml-1 font-normal text-stone-500">ƒ</span>}
                    <span className={`block font-normal tabular-nums ${c.width ? 'text-clay-700' : 'text-stone-500'}`}>
                      {mmToPct(printedMm[k])}%{c.width ? '' : ' อัตโนมัติ'}
                    </span>
                  </th>
                ))}
              </tr>
            </thead>
          </table>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg bg-stone-50 p-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-stone-200 text-xs font-semibold text-stone-600">#</span>
          <label className="flex cursor-pointer items-center gap-1.5 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={showSeq}
              onChange={e => setField('showSeq', e.target.checked)}
            />
            คอลัมน์ลำดับ
          </label>
          <label
            className={`flex items-center gap-1 text-xs text-stone-500 ${showSeq ? '' : 'opacity-40'}`}
            title="กว้างเกินไปจะกินที่คอลัมน์อื่น แคบเกินไปคำว่า “ลำดับ” จะตกบรรทัด"
          >
            กว้าง (%)
            <PercentWidthInput
              ariaLabel="ความกว้างคอลัมน์ลำดับ (%)"
              disabled={!showSeq}
              placeholder={String(mmToPct(SEQ_COLUMN_WIDTH))}
              mm={settings.seqWidth}
              maxPct={roomPct(showSeq ? seqColumnWidth(settings) : 0)}
              over={widthsOver}
              onChange={mm => setField('seqWidth', mm)}
              className={`${ui.inputSm} w-[124px]`}
            />
          </label>
        </div>

        <div className="mt-2 space-y-2">
          {columns.map((col, i) => {
            const others = columns.filter((c, x) => x !== i && (c.type === 'number' || c.type === 'calc'))
            const isPercent = col.calc?.op === 'percent'
            const isWhtRow = col.calc?.op === 'whtRow'
            const operands = col.calc ? calcOperands(col.calc) : []
            const wordsMode = columnAmountWordsMode(col)
            const columnLabel = col.label.trim() || `คอลัมน์ ${i + 1}`
            return (
              <div key={col.key} className={`min-w-0 rounded-xl border border-stone-200 p-3 ${col.hidden ? 'bg-stone-50' : 'bg-white'}`}>
                <div className="grid min-w-0 grid-cols-[1.75rem_minmax(0,1fr)] items-center gap-2 xl:grid-cols-[1.75rem_minmax(0,1fr)_6rem_10rem_8.5rem_8.75rem]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-clay-50 text-xs font-semibold text-clay-600">{i + 1}</span>
                  <GrowTextarea
                    className={`${ui.inputSm} w-full min-w-0`}
                    placeholder="ชื่อคอลัมน์"
                    title="กด Enter เพื่อขึ้นบรรทัดใหม่ในหัวตาราง"
                    value={col.label}
                    onChange={v => patchColumn(i, { label: v })}
                  />
                  <div className="col-span-2 grid grid-cols-2 items-center gap-2 xl:contents">
                    <select className={`${ui.inputSm} w-full min-w-0`} title="ชนิดข้อมูล" value={col.type} onChange={e => changeType(i, e.target.value as ColumnType)}>
                      <option value="text">ข้อความ</option>
                      <option value="number">ตัวเลข</option>
                      <option value="date">วันที่</option>
                      <option value="select">ตัวเลือก</option>
                      <option value="calc">คำนวณ</option>
                    </select>
                    <label className="flex min-w-0 items-center gap-1 whitespace-nowrap text-xs text-stone-500 [&>span]:min-w-0 [&>span]:flex-1" title="ส่วนแบ่งของความกว้างตาราง (ทั้งตาราง = 100%) · เว้นว่าง = แบ่งส่วนที่เหลือให้อัตโนมัติ">
                      กว้าง (%)
                      <PercentWidthInput
                        ariaLabel={`ความกว้างคอลัมน์ ${i + 1} (%)`}
                        placeholder={autoPct(col) !== null ? `อัตโนมัติ ${autoPct(col)}%` : 'อัตโนมัติ'}
                        mm={col.width}
                        maxPct={roomPct(col.hidden ? 0 : col.width ?? 0)}
                        over={widthsOver && !col.hidden}
                        onChange={mm => patchColumn(i, { width: mm })}
                        className={`${ui.inputSm} w-full min-w-0`}
                      />
                    </label>
                    <div className="col-span-2 flex items-center gap-x-3 whitespace-nowrap sm:col-span-1">
                      <label className="flex cursor-pointer select-none items-center gap-1.5 text-sm text-stone-700" title="เอาออกจากเอกสารโดยไม่ต้องลบคอลัมน์">
                        <input type="checkbox" checked={!col.hidden} onChange={() => toggleVisible(i)} />
                        แสดง
                      </label>
                      {!isTextCol(col.type) && (
                        <label
                          className="flex cursor-pointer select-none items-center gap-1.5 text-sm text-stone-700"
                          title="ยอดรวมของเอกสาร — ใช้คิด VAT หัก ณ ที่จ่าย ยอดสุทธิ และจำนวนเงินตัวอักษร"
                        >
                          <input type="radio" name="docTotalColumn" checked={!!col.isTotal} onChange={() => setTotalColumn(i)} />
                          ยอดรวม
                        </label>
                      )}
                    </div>
                    <div className="col-span-2 flex items-center justify-end gap-1 sm:col-span-1">
                      <button className={iconBtn} onClick={() => moveColumn(i, -1)} disabled={i === 0} title="เลื่อนขึ้น"><ChevronUp size={16} /></button>
                      <button className={iconBtn} onClick={() => moveColumn(i, 1)} disabled={i === columns.length - 1} title="เลื่อนลง"><ChevronDown size={16} /></button>
                      <button className={iconBtn} onClick={() => insertColumnAt(i + 1)} title="แทรกคอลัมน์ถัดจากนี้"><Plus size={16} /></button>
                      <button className={iconBtn} onClick={() => removeColumn(i)} title="ลบคอลัมน์"><Trash2 size={16} /></button>
                    </div>
                  </div>
                </div>

                {!isTextCol(col.type) && (
                  <div className={`${subPanel} mt-2 min-w-0 space-y-2`}>
                    {col.type === 'calc' && (
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <span className="shrink-0 text-xs font-medium text-stone-600">คำนวณจาก</span>
                        <select className={`${ui.inputSm} min-w-0 max-w-full`} aria-label={`สูตร ${columnLabel}`} value={col.calc?.op ?? 'multiply'} onChange={e => changeOp(i, e.target.value as CalcDef['op'])}>
                          {(['multiply', 'subtract', 'add', 'divide', 'percent', 'whtRow'] as CalcDef['op'][]).map(op => <option key={op} value={op}>{OP_LABELS[op]}</option>)}
                        </select>
                        {isWhtRow ? (
                          <>
                            <select className={`${ui.inputSm} min-w-0 max-w-full`} aria-label="คอลัมน์ที่ใช้คิดหัก ณ ที่จ่าย" value={operands[0] ?? ''} onChange={e => patchCalc(i, { a: e.target.value })}>
                              <option value="">— เลือกคอลัมน์ —</option>
                              {others.map(o => <option key={o.key} value={o.key}>{o.label || o.key}</option>)}
                            </select>
                            <span className="text-xs text-stone-500">× อัตราที่เลือกในแต่ละรายการ</span>
                          </>
                        ) : isPercent ? (
                          <>
                            <select className={`${ui.inputSm} min-w-0 max-w-full`} value={operands[0] ?? ''} onChange={e => patchCalc(i, { a: e.target.value })}>
                              <option value="">— เลือกคอลัมน์ —</option>
                              {others.map(o => <option key={o.key} value={o.key}>{o.label || o.key}</option>)}
                            </select>
                            <input type="number" className={`${ui.inputSm} w-20 text-right`} value={col.calc?.percent ?? 0} onChange={e => patchCalc(i, { percent: Number(e.target.value) })} />
                            <span className="text-xs text-stone-500">%</span>
                          </>
                        ) : (
                          <>
                            {operands.map((opKey, opIdx) => (
                              <div key={opIdx} className="flex min-w-0 max-w-full items-center gap-1.5">
                                {opIdx > 0 && <span className="text-sm text-stone-500">{OP_SYMBOL[col.calc?.op ?? 'multiply']}</span>}
                                <select className={`${ui.inputSm} min-w-0 max-w-full`} value={opKey} onChange={e => setOperand(i, opIdx, e.target.value)}>
                                  <option value="">— เลือกคอลัมน์ —</option>
                                  {others.map(o => <option key={o.key} value={o.key}>{o.label || o.key}</option>)}
                                </select>
                                <button
                                  type="button"
                                  className={`${iconBtn} shrink-0`}
                                  onClick={() => removeOperand(i, opIdx)}
                                  disabled={operands.length <= 2}
                                  title="ลบค่านี้"
                                ><X size={14} /></button>
                              </div>
                            ))}
                            <button type="button" className={btnDashedSm} onClick={() => addOperand(i)}>
                              <Plus size={14} /> เพิ่มค่า
                            </button>
                          </>
                        )}
                      </div>
                    )}
                    {col.type === 'calc' && brokenOperands(col).length > 0 && (
                      <p className="text-xs text-brick-600">
                        สูตรนี้ยังอ้างถึงคอลัมน์ที่ไม่มีอยู่หรือยังไม่ได้เลือก ผลลัพธ์จะเป็น 0 ทุกแถว
                      </p>
                    )}
                    <div className={`flex min-w-0 flex-wrap items-center gap-x-4 gap-y-2 ${col.type === 'calc' ? 'border-t border-stone-200 pt-2' : ''}`}>
                      {col.type === 'calc' && col.calc?.op === 'subtract' && (
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700" title="คำนวณเมื่อกรอกยอดครบทุกช่องที่ใช้ลบ">
                          <input type="checkbox" checked={!!col.calc.floorAtZero} onChange={e => patchCalc(i, { floorAtZero: e.target.checked })} />
                          ถ้าผลติดลบ ให้เป็น 0
                        </label>
                      )}
                      <div className="flex min-w-0 flex-wrap items-center gap-2">
                        <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
                          <input
                            type="checkbox"
                            aria-label={`แสดงยอดรวมเป็นตัวอักษร ${columnLabel}`}
                            checked={!!wordsMode}
                            onChange={e => patchColumn(i, e.target.checked
                              ? { amountWordsMode: 'column' }
                              : { amountWordsMode: undefined, amountWordsLabel: undefined })}
                          />
                          แสดงยอดรวมเป็นตัวอักษร
                        </label>
                        {wordsMode && (
                          <select
                            className={`${ui.inputSm} min-w-0 max-w-full`}
                            aria-label={`รูปแบบจำนวนเงิน ${columnLabel}`}
                            value={wordsMode}
                            onChange={e => patchColumn(i, {
                              amountWordsMode: e.target.value === 'custom' ? undefined : e.target.value === 'plain' ? 'plain' : 'column',
                            })}
                          >
                            <option value="column">ใช้ชื่อคอลัมน์</option>
                            <option value="plain">แสดงแค่ “เป็นจำนวนเงิน”</option>
                            {col.amountWordsLabel?.trim() && <option value="custom">ใช้ชื่อเดิม: {col.amountWordsLabel.trim()}</option>}
                          </select>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {col.type === 'select' && (
                  // Folded by default: a list of fourteen banks made the column a page long.
                  <details className={`${subPanel} group/opts mt-2`}>
                    <summary className="flex cursor-pointer list-none items-center gap-2 text-xs text-stone-600">
                      <ChevronDown size={14} className="shrink-0 text-stone-400 transition-transform group-open/opts:rotate-180" />
                      <span className="font-medium">ตัวเลือก {(col.options ?? []).filter(o => o.trim()).length}</span>
                      <span className="min-w-0 flex-1 truncate text-stone-500">{(col.options ?? []).filter(o => o.trim()).join(', ')}</span>
                    </summary>
                    <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                      {(col.options ?? []).map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2">
                          <span className="w-5 shrink-0 text-right text-xs text-stone-500">{optIdx + 1}.</span>
                          <input
                            className={`${ui.inputSm} flex-1`}
                            value={opt}
                            placeholder={`ตัวเลือกที่ ${optIdx + 1}`}
                            onChange={e => setOption(i, optIdx, e.target.value)}
                          />
                          <button type="button" className={iconBtn} onClick={() => removeOption(i, optIdx)} title="ลบตัวเลือก"><X size={14} /></button>
                        </div>
                      ))}
                    </div>
                    <button type="button" className={`${btnDashedSm} mt-2`} onClick={() => addOption(i)}>
                      <Plus size={14} /> เพิ่มตัวเลือก
                    </button>
                  </details>
                )}
              </div>
            )
          })}
        </div>

        <div className="mt-3 flex flex-wrap gap-2">
          <button className={ui.btnDashed} onClick={() => insertColumnAt(columns.length)}>
            <Plus size={16} /> เพิ่มคอลัมน์
          </button>
          <button className={btnDashedSm} onClick={addMultiplyColumn} title="สร้างคอลัมน์คำนวณ คูณคอลัมน์ตัวเลขสองช่องล่าสุด เช่น วันทำงาน × วันละ">
            <Plus size={14} /> คอลัมน์คูณ (เช่น วันทำงาน × วันละ)
          </button>
          {columns.length > 0 && (
            <button className={btnDashedSm} onClick={() => insertColumnAt(0)}>
              <Plus size={14} /> แทรกไว้บนสุด
            </button>
          )}
        </div>
      </Section>

      <Section title="ข้อความในเอกสาร" summary={textSummary}>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Field label="เหนือตาราง">
            <TemplateTextarea
              value={settings.introText ?? ''}
              placeholder="เว้นว่างถ้าไม่ใช้"
              onChange={v => setSettings(s => ({ ...s, introText: v }))}
            />
          </Field>
          <Field label="ใต้ตาราง (เหนือลายเซ็น)">
            <TemplateTextarea
              value={settings.bodyText ?? ''}
              placeholder="เว้นว่างถ้าไม่ใช้"
              onChange={v => setSettings(s => ({ ...s, bodyText: v }))}
            />
          </Field>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={settings.showRequester !== false} onChange={e => setSettings(s => ({ ...s, showRequester: e.target.checked }))} />
            แสดงชื่อ-ตำแหน่งผู้เบิก
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm text-stone-700">
            <input type="checkbox" checked={!hasColumnAmountWords && settings.showAmountWords !== false} disabled={hasColumnAmountWords} onChange={e => setSettings(s => ({ ...s, showAmountWords: e.target.checked }))} />
            {hasColumnAmountWords ? 'แสดงยอดตามคอลัมน์ที่เลือกแทนยอดสุทธิ' : 'แสดงยอดสุทธิเป็นตัวอักษร'}
          </label>
        </div>
      </Section>

      <Section title="ช่องลายเซ็น" summary={`${sigBlocks().length} ช่อง · ${sigBlocks().map(b => b.label).join(', ')}`}>
        <div className="space-y-2">
          {sigBlocks().map((b, i) => (
            <div key={b.id} className="flex items-center gap-2">
              <input className={`${ui.inputSm} min-w-0 flex-1`} value={b.label} placeholder="ชื่อตำแหน่ง" onChange={e => setSigLabel(i, e.target.value)} />
              {i === 0 && <Badge tone="blue">ผู้เบิก · เซ็นอัตโนมัติ</Badge>}
              <button className={iconBtn} onClick={() => moveSigBlock(i, -1)} disabled={i === 0} title="เลื่อนขึ้น"><ChevronUp size={16} /></button>
              <button className={iconBtn} onClick={() => moveSigBlock(i, 1)} disabled={i === sigBlocks().length - 1} title="เลื่อนลง"><ChevronDown size={16} /></button>
              <button className={iconBtn} onClick={() => removeSigBlock(i)} title="ลบช่อง"><Trash2 size={16} /></button>
            </div>
          ))}
        </div>
        <button className={`${btnDashedSm} mt-3`} onClick={addSigBlock} disabled={sigBlocks().length >= MAX_SIGNATURE_BLOCKS}>
          <Plus size={14} /> เพิ่มช่องลายเซ็น (สูงสุด {MAX_SIGNATURE_BLOCKS})
        </button>
      </Section>

      <Section title="หมวดค่าใช้จ่าย" summary={settings.categories.filter(Boolean).length ? settings.categories.filter(Boolean).join(', ') : 'ไม่มี'}>
        <div className="flex flex-wrap items-center gap-2">
          {settings.categories.map((c, i) => (
            <span key={i} className="inline-flex items-center rounded-lg border border-stone-200 bg-stone-50 pl-2.5 focus-within:border-clay-500 focus-within:bg-white">
              <input
                className="bg-transparent py-1.5 text-sm text-stone-900 placeholder:text-stone-400 focus:outline-none"
                size={Math.max(6, c.length + 1)}
                value={c}
                placeholder="ชื่อหมวด"
                onChange={e => setCategory(i, e.target.value)}
              />
              <button type="button" onClick={() => removeCategory(i)} aria-label={`ลบหมวด ${c}`} className="px-1.5 py-1.5 text-stone-400 hover:text-brick-600">
                <X size={14} />
              </button>
            </span>
          ))}
          <button className={btnDashedSm} onClick={addCategory}><Plus size={14} /> เพิ่ม</button>
        </div>
      </Section>

      <Section title="หมายเหตุท้ายเอกสาร" summary={settings.notes.length ? `${settings.notes.length} ข้อ` : 'ไม่มี'}>
        {settings.notes.length > 0 && (
          <div className="space-y-2">
            {settings.notes.map((n, i) => (
              <div key={i} className="flex items-start gap-2">
                <GrowTextarea className={`${ui.input} min-h-[44px] py-2`} value={n} onChange={v => setNote(i, v)} />
                <button className={`${iconBtn} mt-1.5`} onClick={() => removeNote(i)} title="ลบหมายเหตุ"><Trash2 size={16} /></button>
              </div>
            ))}
          </div>
        )}
        <button className={`${btnDashedSm} mt-2`} onClick={addNote}><Plus size={14} /> เพิ่มหมายเหตุ</button>
      </Section>

      <Section title="หัวบริษัทและอักษรนำรหัสฟอร์ม">
        <div className="space-y-3">
          {companies.map(company => (
            <div key={company.id} className={`${subCard} flex flex-wrap items-center gap-4`}>
              <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-50">
                {company.logo
                  ? <img src={company.logo} alt={company.name} className="h-full w-full object-contain" />
                  : <span className="px-1 text-center text-[10px] leading-tight text-stone-400">ไม่มีโลโก้</span>}
              </div>
              <div className="min-w-[140px] flex-1 text-sm font-semibold text-stone-900">{company.name}</div>
              <form
                key={company.formCodePrefix ?? ''}
                className="flex items-end gap-2"
                onSubmit={e => {
                  e.preventDefault()
                  void saveCompanyPrefix(company, String(new FormData(e.currentTarget).get('prefix') ?? ''))
                }}
              >
                <label className="text-xs text-stone-600">
                  อักษรนำ
                  <input name="prefix" className={`${ui.inputSm} mt-1 block w-16 uppercase`} maxLength={1} pattern="[A-Za-z]" defaultValue={company.formCodePrefix ?? ''} />
                </label>
                <button type="submit" className={ui.btnSecondary} disabled={savingCompanyPrefix}>บันทึกอักษรนำ</button>
              </form>
              <div className="flex items-center gap-2">
                <input
                  type="file"
                  accept="image/*"
                  className="text-xs text-stone-500 file:mr-2 file:cursor-pointer file:rounded-lg file:border-0 file:bg-clay-50 file:px-3 file:py-2 file:text-sm file:font-medium file:text-clay-700 hover:file:bg-clay-100"
                  onChange={e => onLogoPick(company, e.target.files?.[0])}
                />
                {company.logo && (
                  <button className={iconBtn} onClick={() => removeLogo(company)} title="ลบโลโก้"><Trash2 size={16} /></button>
                )}
              </div>
            </div>
          ))}
        </div>
      </Section>
      </div>
      )}
    </div>
  )
}

