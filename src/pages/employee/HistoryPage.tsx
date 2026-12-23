import { uiAlert, uiConfirm } from '../../components/dialog/dialogService'
import { dbErrorMessage } from '../../shared/dbError'
import OlderVersionRow, { roundLabel } from '../../components/OlderVersionRow'
import EmptyRow from '../../components/EmptyRow'
import { Fragment, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Ban, ChevronDown, ChevronRight, Copy, FilePen, History, Pencil, Printer, RotateCcw, Send, Signature, Trash2 } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { listMySubmissions, submissionAmount, amountOf, deleteSubmission, subStatus, isUnsigned, onlyOwnerSigns, hasUnsignedLine, listSigners, cancelSigning, signedByOthers, voidingAvailable } from '../../data/submissions'
import type { Signer } from '../../data/submissions'
import { getVersionCounts, editLabel } from '../../data/versions'
import { listForms } from '../../data/formSettings'
import { listGroups } from '../../data/formGroups'
import type { SubmissionSummary, FormSettings, FormGroup } from '../../types/schema'
import { formSignatureBlocks } from '../../types/schema'
import { formatDate, formatDateTime } from '../../shared/date'
import { formatMoney } from '../../shared/money'
import type { Filters } from '../../shared/submissionFilter'
import { emptyFilters, applyFilters, filterChoices } from '../../shared/submissionFilter'
import SubmissionFilterBar from '../../components/SubmissionFilterBar'
import AssignSignersModal from '../../components/AssignSignersModal'
import StatusBadge from '../../components/StatusBadge'
import DocNumberCell from '../../components/DocNumberCell'
import { askAndVoid } from '../../components/voidDocument'
import { ActionGroup, ActionGroupItem, ActionGroupSlot, PrimaryAction, PrimarySlot, RowMenu } from '../../components/RowActions'
import type { RowMenuItem } from '../../components/RowActions'
import Pagination from '../../components/Pagination'
import TableSkeleton from '../../components/TableSkeleton'
import { recall, remember } from '../../shared/cache'
import { usePagination } from '../../shared/usePagination'
import { useRememberedScroll, useRememberedState } from '../../shared/rememberedView'
import { chainRows, chainLength } from '../../shared/revisionChain'
import { PageHeader, ui } from '../../components/ui'
import ColumnPicker from '../../components/ColumnPicker'
import type { PickableColumn } from '../../components/ColumnPicker'
import { useHiddenColumns } from '../../shared/useHiddenColumns'
import { useLiveSubmissions } from '../../shared/liveSubmissions'
import { clearNewDocs, readNewDocs } from '../../shared/newDocs'

interface Column extends PickableColumn {
  thCls?: string
  tdCls: string
  cell: (r: SubmissionSummary) => ReactNode
}

export default function HistoryPage() {
  const { profile } = useAuth()
  const mineKey = `subs:mine`
  const [rows, setRows] = useState<SubmissionSummary[]>(() => recall<SubmissionSummary[]>(mineKey) ?? [])
  const [loading, setLoading] = useState(() => recall(mineKey) === undefined)
  const [forms, setForms] = useState<FormSettings[]>([])
  const [vcounts, setVcounts] = useState<Record<string, number>>({})
  // Where the list was left — filters, folded-open lines, page, scroll — comes
  // back with the person who comes back to it (shared/rememberedView).
  const [filters, setFilters] = useRememberedState<Filters>('myHistory:filters', emptyFilters)
  const [openIds, setOpenIds] = useRememberedState<string[]>('myHistory:open', [])
  const open = useMemo(() => new Set(openIds), [openIds])
  function toggleOpen(id: string) {
    setOpenIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]))
  }
  const [signers, setSigners] = useState<Signer[]>([])
  const [groups, setGroups] = useState<FormGroup[]>([])
  const [signModal, setSignModal] = useState<SubmissionSummary | null>(null)
  function load() { if (profile) listMySubmissions(profile.uid).then(r => { setRows(remember(mineKey, r)); setLoading(false) }).catch(() => setLoading(false)) }
  // An approver signs: the status here changes without a refresh.
  useLiveSubmissions(load)
  // Saved since the history was last opened: marked ใหม่ here, and opening it clears the menu's count.
  const [fresh] = useState(() => new Set(readNewDocs(profile?.uid ?? '')))
  useEffect(() => { clearNewDocs(profile?.uid ?? '') }, [profile?.uid])
  useEffect(() => { load(); getVersionCounts().then(setVcounts) }, [profile])
  useEffect(() => { listForms().then(setForms); listSigners().then(setSigners); listGroups().then(setGroups) }, [])

  const formGroup = (ft: string) => forms.find(f => f.formType === ft)?.groupId ?? groups[0]?.id

  const formOf = (ft: string) => forms.find(f => f.formType === ft)
  const formName = (ft: string) => { const f = formOf(ft); return f?.name || f?.title || '—' }
  const myName = () => profile ? `${profile.firstName} ${profile.lastName}` : ''
  const filtered = applyFilters(rows, filters, { formGroup, formName, groups: groups })
  // A corrected document and the rounds before it are one line, folded.
  const chains = chainRows(filtered, rows)
  // Ten lines a page, as on ประวัติการพิมพ์ทั้งหมด; a filter change starts at page 1.
  const pager = usePagination(chains, { pageSize: 10, storageKey: 'pageSize:myHistory', rememberKey: 'myHistory:page' })
  useRememberedScroll('myHistory', rows.length > 0)
  function changeFilters(f: Filters) { setFilters(f); pager.setPage(1) }
  // The filter offers only the folders and forms this person may use (and any
  // their own documents were made on).
  const choices = filterChoices(forms, groups, {
    accessGroup: profile?.accessGroup, isAdmin: profile?.role === 'admin', usedFormTypes: rows.map(r => r.formType),
  })
  // "เซ็น / ส่งเซ็น" — sign your own line, take your signature back off, or
  // send the other lines out. Worth opening while some line is unsigned, or
  // while the requester's own signature is the only one (and can come off).
  const blocksOf = (r: SubmissionSummary) => formSignatureBlocks(formOf(r.formType))
  const canSignOrSend = (r: SubmissionSummary) =>
    !!formOf(r.formType) && (hasUnsignedLine(r, blocksOf(r)) || onlyOwnerSigns(r))
  // The highlighted button only where the document is still waiting on
  // something. A document others have signed in full may keep a line for pen —
  // sending that one out too is the smaller send icon beside it instead.
  const signingIsNext = (r: SubmissionSummary) =>
    hasUnsignedLine(r, blocksOf(r)) && (subStatus(r) !== 'signed' || onlyOwnerSigns(r))
  // Admins sign their own document on the spot, without sending it to anyone
  // first — and take a signature back off again when they signed the wrong
  // line. Always offered, including on a fully signed document (which is
  // exactly when a mistake needs undoing).
  const isAdmin = profile?.role === 'admin'
  const canSignNow = () => isAdmin

  // v2: พิมพ์ล่าสุด starts hidden, as on ประวัติการพิมพ์ทั้งหมด; a new key so the default reaches people who opened the page before.
  const { hidden, toggle, reset } = useHiddenColumns('cols:myHistory:v2', ['lastPrinted'])
  const navigate = useNavigate()
  // A corrected document's earlier rounds fold under it; this button opens them.
  function foldToggle(r: SubmissionSummary, older: SubmissionSummary[]) {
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
  const olderOf = new Map(chains.map(c => [c.latest.id, c.older]))

  const columns: Column[] = [
    {
      key: 'form', label: 'เอกสาร', locked: true, tdCls: 'whitespace-nowrap',
      // The form's name over the number; long names are cut with … and shown in full on hover.
      cell: r => (
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="max-w-[260px] truncate font-medium text-stone-900" title={formName(r.formType)}>{formName(r.formType)}</span>
            {foldToggle(r, olderOf.get(r.id) ?? [])}
            {fresh.has(r.id) && <span className="rounded bg-clay-600 px-1.5 py-0.5 text-[10px] font-medium text-white">ใหม่</span>}
          </div>
          <div className="mt-0.5 text-[12px] tabular-nums text-stone-500"><DocNumberCell sub={r} /></div>
        </div>
      ),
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
    { key: 'amount', label: 'ยอดสุทธิ (บาท)', thCls: 'text-right', tdCls: 'whitespace-nowrap text-right font-medium tabular-nums text-stone-900', cell: r => formatMoney(submissionAmount(r)) },
    // How many times it was edited rides in the status line, rather than a column of dashes.
    {
      key: 'status', label: 'สถานะ', tdCls: 'whitespace-nowrap',
      cell: r => (
        <StatusBadge sub={r} note={editLabel(r, vcounts) || undefined} />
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

  async function onDelete(r: SubmissionSummary) {
    if (!(await uiConfirm(`ลบถาวร ยกเลิกไม่ได้`, { title: `ลบเอกสาร "${r.docNumber || 'ไม่มีเลขที่'}" ?`, tone: 'danger', confirmText: 'ลบ' }))) return
    try {
      // A signed document cannot be deleted; the requester's own signature,
      // the only one on it, comes off first.
      if (onlyOwnerSigns(r)) await cancelSigning(r.id)
      await deleteSubmission(r.id); load()
    }
    catch { uiAlert('ลบเอกสารไม่สำเร็จ') }
  }

  async function onCancelSign(r: SubmissionSummary) {
    // Offered only while nobody else has signed (signedByOthers): the only
    // signature it can clear is the requester's own.
    if (!(await uiConfirm(`ยกเลิกการส่งเซ็น "${r.docNumber}" ? เอกสารจะกลับไปสถานะ "บันทึกแล้ว"`, { tone: 'danger', confirmText: 'ยกเลิกส่งเซ็น' }))) return
    try { await cancelSigning(r.id); load() }
    catch (e) { uiAlert(dbErrorMessage(e), { title: 'ยกเลิกไม่สำเร็จ' }) }
  }
  // Frozen: signed by someone else, so it cannot change any more — correcting
  // it makes a new document, and this one is cancelled in its favour. Signed by
  // the requester alone — even while sent to others who have not signed yet —
  // it is still edited in place (FormPage).
  const isFrozen = (r: SubmissionSummary) => (r.signatures ?? []).some(x => x.status === 'signed' && x.assignedUid !== r.createdBy)
  // Deleted while nobody else has been asked; otherwise kept, and cancelled instead.
  const isDeletable = (r: SubmissionSummary) => !r.voided && (isUnsigned(r) || onlyOwnerSigns(r))
  // The everyday steps (edit, print, and sign when it is next) sit on the row;
  // the rest wait behind ⋯.
  function menuFor(r: SubmissionSummary): RowMenuItem[] {
    const voided = !!r.voided
    const items: RowMenuItem[] = [
      { label: 'คัดลอกเป็นเอกสารใหม่', icon: <Copy size={15} />, onClick: () => navigate(`/form/${r.formType}?clone=${r.id}`) },
    ]
    if (!voided && !signingIsNext(r) && (canSignOrSend(r) || canSignNow())) items.push({ label: 'เซ็น / ส่งเซ็น', icon: <Send size={15} />, onClick: () => setSignModal(r) })
    if (!voided && subStatus(r) === 'pending' && !signedByOthers(r)) items.push({ label: 'ยกเลิกการส่งให้เซ็น', icon: <RotateCcw size={15} />, onClick: () => onCancelSign(r) })
    if (!voided && !isDeletable(r) && voidingAvailable()) items.push({ label: 'ยกเลิกเอกสาร', icon: <Ban size={15} />, onClick: async () => { if (await askAndVoid(r)) load() } })
    if (isDeletable(r)) items.push({ label: 'ลบเอกสาร', icon: <Trash2 size={15} />, danger: true, onClick: () => onDelete(r) })
    return items
  }
  return (
    <div>
      <PageHeader
        icon={<History size={20} />}
        title="ประวัติเอกสารของฉัน"
      />
      <div className="mb-4 rounded-2xl border border-stone-200/60 bg-white p-3 shadow-[0_2px_8px_rgba(0,0,0,0.04)]">
        <SubmissionFilterBar stacked value={filters} onChange={changeFilters} forms={choices.forms} groups={choices.groups} formGroup={formGroup}
          resultCount={chains.length} total={chainRows(rows).length} amount={amountOf(chains.map(c => c.latest))}
          extra={<ColumnPicker columns={columns} hidden={hidden} onToggle={toggle} onReset={reset} />} />
      </div>
      <div className={ui.tableCard}>
      <div className={ui.tableScroll}>
        <table className={ui.gridTable}>
          <thead className={ui.gridThead}>
            <tr>
              {shown.map(c => <th key={c.key} className={`${ui.gridTh} ${c.thCls ?? ''}`}>{c.label}</th>)}
              <th className="px-4 py-3" aria-label="การจัดการ" />
            </tr>
          </thead>
          <tbody className={ui.gridTbody}>
            {pager.pageItems.map(({ latest: r, older }) => {
              // A cancelled document is a record: it can be looked at, printed
              // and copied, nothing more.
              const voided = !!r.voided
              const frozen = isFrozen(r)
              const canVoid = voidingAvailable()
              const primary = !voided && signingIsNext(r)
              const showing = open.has(r.id)
              return (
                <Fragment key={r.id}>
                <tr className={ui.tr}>
                  {shown.map(c => (
                    <td key={c.key} className={`${ui.gridTd} ${c.tdCls}`}>{c.cell(r)}</td>
                  ))}
                  <td className="whitespace-nowrap px-4 py-3.5">
                    <div className="flex items-center justify-end gap-2">
                      {/* The main thing to do comes first — fixed width, so the buttons after it line up down the table. */}
                      {primary
                        ? <PrimaryAction label="เซ็นเอง หรือส่งให้คนอื่นเซ็น" short="เซ็น / ส่งเซ็น" onClick={() => setSignModal(r)} icon={<Signature size={15} />} />
                        : <PrimarySlot />}
                      <ActionGroup>
                        {voided || (frozen && !canVoid) ? <ActionGroupSlot /> : frozen
                          ? <ActionGroupItem label="แก้ไขเป็นฉบับใหม่ — ฉบับนี้จะถูกยกเลิก" to={`/form/${r.formType}?revise=${r.id}`} icon={<FilePen size={16} />} />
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
              <EmptyRow colSpan={shown.length + 1} icon={<History size={20} />}>

                {rows.length === 0 ? 'ยังไม่มีเอกสาร' : 'ไม่พบเอกสารที่ตรงกับตัวกรอง'}

              </EmptyRow>
            )}
          </tbody>
        </table>
      </div>
      {chains.length > 0 && (
        <Pagination page={pager.page} pageCount={pager.pageCount} pageSize={pager.pageSize} from={pager.from} to={pager.to} total={pager.total}
          onPage={pager.setPage} onPageSize={pager.setPageSize} />
      )}
      </div>

      {signModal && profile && (
        <AssignSignersModal
          submission={signModal}
          settings={formOf(signModal.formType) ?? ({ signatureBlocks: formSignatureBlocks(null) } as FormSettings)}
          signers={signers}
          currentUid={profile.uid}
          currentName={myName()}
          currentSignature={profile.signatureImage}
          canSignAny={canSignNow()}
          onClose={() => setSignModal(null)}
          onDone={load}
        />
      )}
    </div>
  )
}
