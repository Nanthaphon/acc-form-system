import { uiAlert, uiConfirm } from '../../components/dialog/dialogService'
import OlderVersionRow, { roundLabel } from '../../components/OlderVersionRow'
import EmptyRow from '../../components/EmptyRow'
import { Fragment, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import type { ReactNode } from 'react'
import { ArchiveRestore, Ban, ChevronDown, ChevronRight, Copy, FilePen, Pencil, Printer, Trash2 } from 'lucide-react'
import { ActionGroup, ActionGroupItem, ActionGroupSlot, RowMenu } from '../../components/RowActions'
import type { RowMenuItem } from '../../components/RowActions'
import { AVATAR_TONE, initialsOf } from '../../shared/initials'
import { listAllSubmissions, submissionAmount, amountOf, deleteSubmission, isSigned, voidingAvailable } from '../../data/submissions'
import { chainRows, chainLength } from '../../shared/revisionChain'
import StatusBadge from '../../components/StatusBadge'
import DocNumberCell from '../../components/DocNumberCell'
import { askAndUnvoid, askAndVoid } from '../../components/voidDocument'
import { getVersionCounts, editLabel } from '../../data/versions'
import { listEmployees } from '../../data/users'
import { listForms } from '../../data/formSettings'
import { listGroups } from '../../data/formGroups'
import type { SubmissionSummary, UserProfile, FormSettings, FormGroup } from '../../types/schema'
import { formatDate, formatDateTime } from '../../shared/date'
import type { Filters } from '../../shared/submissionFilter'
import { emptyFilters, applyFilters } from '../../shared/submissionFilter'
import { useHiddenColumns } from '../../shared/useHiddenColumns'
import { usePagination } from '../../shared/usePagination'
import Pagination from '../../components/Pagination'
import TableSkeleton from '../../components/TableSkeleton'
import { recall, remember } from '../../shared/cache'
import SubmissionFilterBar from '../../components/SubmissionFilterBar'
import ColumnPicker from '../../components/ColumnPicker'
import type { PickableColumn } from '../../components/ColumnPicker'
import { PageHeader, ui } from '../../components/ui'
import { formatMoney } from '../../shared/money'
import { useLiveSubmissions } from '../../shared/liveSubmissions'

// Roomier than the shared cell: two lines in most cells, so the rows can breathe.
const TD = 'border-r border-stone-200 px-4 py-3.5 text-stone-700'
const TH = 'whitespace-nowrap border-r border-stone-200 px-4 py-3 text-left text-xs font-semibold text-stone-700'

interface Column extends PickableColumn {
  thCls?: string
  tdCls: string
  cell: (r: SubmissionSummary) => ReactNode
}

export default function PrintHistoryPage() {
  const [rows, setRows] = useState<SubmissionSummary[]>(() => recall<SubmissionSummary[]>('subs:all') ?? [])
  // Nothing to show yet — the first visit; a return shows the last list while the new one loads.
  const [loading, setLoading] = useState(() => recall('subs:all') === undefined)
  const [employees, setEmployees] = useState<UserProfile[]>([])
  const [forms, setForms] = useState<FormSettings[]>([])
  const [groups, setGroups] = useState<FormGroup[]>([])
  const [vcounts, setVcounts] = useState<Record<string, number>>({})
  const [filters, setFilters] = useState<Filters>(emptyFilters)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const navigate = useNavigate()
  // v2: พิมพ์ล่าสุด starts hidden; a new key so the default reaches people who opened the page before.
  const { hidden, toggle, reset } = useHiddenColumns('cols:printHistory:v2', ['lastPrinted'])

  function loadRows() { listAllSubmissions().then(r => { setRows(remember('subs:all', r)); setLoading(false) }).catch(() => setLoading(false)) }
  useLiveSubmissions(loadRows)
  useEffect(() => {
    loadRows()
    listEmployees().then(setEmployees)
    listForms().then(setForms)
    listGroups().then(setGroups)
    getVersionCounts().then(setVcounts)
  }, [])

  function toggleOpen(id: string) {
    setOpen(o => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n })
  }

  async function onDelete(r: SubmissionSummary) {
    if (!(await uiConfirm(`ลบถาวร ยกเลิกไม่ได้`, { title: `ลบเอกสาร "${r.docNumber || 'ไม่มีเลขที่'}" ?`, tone: 'danger', confirmText: 'ลบ' }))) return
    try { await deleteSubmission(r.id); loadRows() }
    catch { uiAlert('ลบเอกสารไม่สำเร็จ') }
  }

  const byEmployeeId = useMemo(() => new Map(employees.map(e => [e.employeeId, e])), [employees])
  const formName = (ft: string) => {
    const f = forms.find(x => x.formType === ft)
    return f?.name || f?.title || ft
  }

  const formGroup = (ft: string) => forms.find(f => f.formType === ft)?.groupId ?? groups[0]?.id
  const filtered = applyFilters(rows, filters, { formGroup, formName, groups: groups })
  // Every round of a corrected document is one line, with the rounds before it
  // folded underneath — the wrong copies no longer sit between the right ones.
  const chains = chainRows(filtered, rows)
  // Ten lines a page. A filter change starts again from page 1; deleting or
  // cancelling keeps the page open (or steps back one if it was the last line).
  const pager = usePagination(chains, { pageSize: 10, storageKey: 'pageSize:printHistory' })
  // Counted in lines, as the table and the pager count them — a corrected
  // document and its earlier rounds are one line.
  const allLines = chainRows(rows).length
  function changeFilters(f: Filters) { setFilters(f); pager.setPage(1) }

  // The everyday steps (edit, print) sit on the row; the rest wait behind ⋯.
  function menuFor(r: SubmissionSummary): RowMenuItem[] {
    const items: RowMenuItem[] = [
      { label: 'คัดลอกเป็นเอกสารใหม่', icon: <Copy size={15} />, onClick: () => navigate(`/form/${r.formType}?clone=${r.id}`) },
    ]
    if (r.voided) items.push({ label: 'กู้คืนเอกสารที่ยกเลิก', icon: <ArchiveRestore size={15} />, onClick: async () => { if (await askAndUnvoid(r)) loadRows() } })
    else if (voidingAvailable()) items.push({ label: 'ยกเลิกเอกสาร', icon: <Ban size={15} />, onClick: async () => { if (await askAndVoid(r)) loadRows() } })
    items.push({ label: 'ลบเอกสาร', icon: <Trash2 size={15} />, danger: true, onClick: () => onDelete(r) })
    return items
  }

  // A corrected document's earlier rounds fold under it; this button opens them.
  const olderOf = new Map(chains.map(c => [c.latest.id, c.older]))
  function foldToggle(r: SubmissionSummary) {
    const older = olderOf.get(r.id) ?? []
    if (older.length === 0) return null
    const showing = open.has(r.id)
    const label = showing ? 'ซ่อนฉบับก่อนหน้า' : `ดูฉบับก่อนหน้า ${older.length} ฉบับ`
    return (
      <button
        type="button"
        onClick={() => toggleOpen(r.id)}
        aria-expanded={showing}
        title={label}
        aria-label={label}
        className="inline-flex h-5 shrink-0 items-center gap-0.5 rounded-md bg-stone-100 pl-0.5 pr-1.5 text-[11px] font-medium text-stone-600 transition-colors hover:bg-stone-200 hover:text-stone-900"
      >
        {showing ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        {chainLength({ latest: r, older })} ฉบับ
      </button>
    )
  }

  const columns: Column[] = [
    {
      key: 'form', label: 'เอกสาร', locked: true, tdCls: 'whitespace-nowrap',
      // The form's name over the number; long names are cut with … and shown in full on hover.
      cell: r => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="max-w-[260px] truncate font-medium text-stone-900" title={formName(r.formType)}>{formName(r.formType)}</span>
            {foldToggle(r)}
          </div>
          <div className="mt-0.5 text-[12px] tabular-nums text-stone-500"><DocNumberCell sub={r} /></div>
        </div>
      ),
    },
    {
      // Who made it: initials, the name, and the nickname with the employee code beneath.
      key: 'emp', label: 'พนักงาน', tdCls: 'whitespace-nowrap',
      cell: r => {
        const p = byEmployeeId.get(r.createdByEmployeeId)
        const sub = [p?.nickname, r.createdByEmployeeId].filter(Boolean).join(' · ')
        return (
          <div className="flex min-w-0 items-center gap-3">
            <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${AVATAR_TONE}`}>
              {(p && initialsOf(p.firstName, p.lastName)) || '?'}
            </span>
            <div className="min-w-0">
              <div className="text-stone-900">{p ? `${p.firstName} ${p.lastName}` : '—'}</div>
              <div className="mt-0.5 text-[12px] text-stone-500">{sub}</div>
            </div>
          </div>
        )
      },
    },
    // The day, with the time of day under it, so the rows read in order.
    {
      key: 'date', label: 'วันที่', tdCls: 'whitespace-nowrap',
      cell: r => (
        <div>
          <div className="text-stone-900">{formatDate(r.createdAt)}</div>
          <div className="mt-0.5 text-[12px] tabular-nums text-stone-500">{formatDateTime(r.createdAt).slice(11)} น.</div>
        </div>
      ),
    },
    { key: 'amount', label: 'ยอด (บาท)', thCls: 'text-right', tdCls: 'whitespace-nowrap text-right font-medium tabular-nums text-stone-900', cell: r => formatMoney(submissionAmount(r)) },
    // How many times it was edited rides beside the status, rather than a column of dashes.
    {
      key: 'status', label: 'สถานะ', tdCls: 'whitespace-nowrap',
      cell: r => (
        <span className="inline-flex items-center gap-1.5">
          <StatusBadge sub={r} />
          {editLabel(r, vcounts) && <span className="text-xs text-stone-500" title="จำนวนครั้งที่แก้ไขหลังบันทึก">· {editLabel(r, vcounts)}</span>}
        </span>
      ),
    },
    // When it was last printed, and how many times in all.
    {
      key: 'lastPrinted', label: 'พิมพ์ล่าสุด', tdCls: 'whitespace-nowrap',
      cell: r => r.printCount > 0
        ? <>{formatDateTime(r.lastPrintedAt)} <span className="text-xs text-stone-500">· {r.printCount} ครั้ง</span></>
        : <span className="text-stone-500">ยังไม่พิมพ์</span>,
    },
  ]
  const shown = columns.filter(c => c.locked || !hidden.has(c.key))

  return (
    <div>
      <PageHeader
        icon={<Printer size={20} />}
        title="ประวัติการพิมพ์ทั้งหมดในระบบ"
      />
      {/* Said out loud, not hidden: without supabase/2026-10-28-void-documents.sql the
          cancel and R1 buttons cannot work, and quietly leaving them out is how the
          office ended up cancelling documents by hand with a tag. */}
      {!loading && !voidingAvailable() && (
        <div role="alert" className="mb-4 rounded-xl border border-ochre-200 bg-ochre-50 px-4 py-3 text-sm text-ochre-700">
          ฐานข้อมูลยังไม่ได้ติดตั้งระบบยกเลิกเอกสาร — ปุ่ม “ยกเลิกเอกสาร” และ “แก้ไขเป็นฉบับใหม่ (R1)” จึงยังใช้ไม่ได้ · ผู้ดูแลระบบต้องรัน supabase/2026-10-28-void-documents.sql
        </div>
      )}
      <div className="mb-4 rounded-2xl border border-stone-200/60 bg-white p-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
        <SubmissionFilterBar stacked value={filters} onChange={changeFilters} forms={forms} groups={groups} formGroup={formGroup} employees={employees}
          resultCount={chains.length} total={allLines} amount={amountOf(chains.map(c => c.latest))}
          extra={<ColumnPicker columns={columns} hidden={hidden} onToggle={toggle} onReset={reset} />} />
      </div>
      <div className={ui.tableCard}>
      <div className={ui.tableScroll}>
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 border-b border-stone-300 bg-stone-100">
            <tr>
              {shown.map(c => <th key={c.key} className={`${TH} ${c.thCls ?? ''}`}>{c.label}</th>)}
              <th className="px-4 py-3" aria-label="การจัดการ" />
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-200">
            {pager.pageItems.map(({ latest: r, older }) => {
              const showing = open.has(r.id)
              // A document others have signed is no longer changed in place: it
              // is corrected by a new one in its stead, carrying its number and
              // the round of correction (…-R1).
              const corrects = isSigned(r) && voidingAvailable()
              return (
                <Fragment key={r.id}>
                  <tr className={ui.tr}>
                    {shown.map(c => (
                      <td key={c.key} className={`${TD} ${c.tdCls}`}>
                        {c.cell(r)}
                      </td>
                    ))}
                    <td className="whitespace-nowrap px-4 py-3.5">
                      <div className="flex items-center justify-end">
                        <ActionGroup>
                          {/* Cancelled: nothing to change. Signed: corrected as a new round. */}
                          {r.voided
                            ? <ActionGroupSlot />
                            : corrects
                              ? <ActionGroupItem label="แก้ไขเป็นฉบับแก้ไข (R) — ฉบับนี้จะถูกยกเลิก" to={`/form/${r.formType}?revise=${r.id}`} icon={<FilePen size={16} />} />
                              : <ActionGroupItem label="แก้ไขเอกสาร" to={`/submission/${r.id}`} icon={<Pencil size={16} />} />}
                          <ActionGroupItem label="ดูเอกสาร / สั่งพิมพ์" to={`/submission/${r.id}/preview`} icon={<Printer size={16} />} />
                          <RowMenu items={menuFor(r)} />
                        </ActionGroup>
                      </div>
                    </td>
                  </tr>
                  {showing && older.map((o, i) => (
                    <OlderVersionRow key={o.id} doc={o} colSpan={shown.length + 1} label={roundLabel(o.docNumber)} last={i === older.length - 1} />
                  ))}
                </Fragment>
              )
            })}
            {loading && <TableSkeleton cols={shown.length + 1} />}
            {!loading && chains.length === 0 && (
              <EmptyRow colSpan={shown.length + 1} icon={<Printer size={20} />}>

                {rows.length === 0 ? 'ยังไม่มีเอกสาร' : 'ไม่พบเอกสารที่ตรงกับตัวกรอง'}

              </EmptyRow>
            )}
          </tbody>
        </table>
      </div>
      <Pagination page={pager.page} pageCount={pager.pageCount} pageSize={pager.pageSize} from={pager.from} to={pager.to} total={pager.total}
        onPage={pager.setPage} onPageSize={pager.setPageSize} />
      </div>
    </div>
  )
}
