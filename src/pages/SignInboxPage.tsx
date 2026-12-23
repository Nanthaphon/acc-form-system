import { uiAlert, uiConfirm, uiPrompt } from '../components/dialog/dialogService'
import EmptyRow from '../components/EmptyRow'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Eye, Inbox, Signature, Undo2 } from 'lucide-react'
import { ActionGroup, ActionGroupItem, PrimaryAction, RowMenu } from '../components/RowActions'
import Pagination from '../components/Pagination'
import { usePagination } from '../shared/usePagination'
import { useRememberedScroll } from '../shared/rememberedView'
import { AVATAR_TONE, initialsOf } from '../shared/initials'
import { Badge, PageHeader, ui } from '../components/ui'
import DocNumberCell from '../components/DocNumberCell'
import TableSkeleton from '../components/TableSkeleton'
import { useAuth } from '../auth/AuthProvider'
import type { SubmissionSummary, FormSettings, DocSignature } from '../types/schema'
import { listMyAssigned, returnDocument, signDocument, submissionAmount } from '../data/submissions'
import { notifyReturned, notifySigned } from '../data/notify'
import { currentTurn, isMyTurn } from '../data/signOrder'
import { dbErrorMessage } from '../shared/dbError'
import { listForms } from '../data/formSettings'
import { formatDate, formatDateTime } from '../shared/date'
import { formatMoney } from '../shared/money'
import { useLiveSubmissions } from '../shared/liveSubmissions'

// Who asked: initials, the name, and the employee code beneath — as on ประวัติการพิมพ์ทั้งหมด.
function Requester({ s }: { s: SubmissionSummary }) {
  const { firstName, lastName } = s.header
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span aria-hidden className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${AVATAR_TONE}`}>
        {initialsOf(firstName, lastName) || '?'}
      </span>
      <div className="min-w-0">
        <div className="text-stone-900">{firstName} {lastName}</div>
        <div className="mt-0.5 text-[12px] text-stone-500">{s.createdByEmployeeId}</div>
      </div>
    </div>
  )
}

// The day, with the time of day under it.
function When({ at }: { at: number }) {
  return (
    <div>
      <div className="text-stone-900">{formatDate(at)}</div>
      <div className="mt-0.5 text-[12px] tabular-nums text-stone-500">{formatDateTime(at).slice(11)} น.</div>
    </div>
  )
}

// The form's name over the number.
function DocCell({ s, name }: { s: SubmissionSummary; name: string }) {
  return (
    <div className="min-w-0">
      <div className="max-w-[260px] truncate font-medium text-stone-900" title={name}>{name}</div>
      <div className="mt-0.5 text-[12px] tabular-nums text-stone-500"><DocNumberCell sub={s} /></div>
    </div>
  )
}

export default function SignInboxPage() {
  const { profile } = useAuth()
  const [rows, setRows] = useState<SubmissionSummary[]>([])
  const [forms, setForms] = useState<FormSettings[]>([])
  const [loading, setLoading] = useState(true)

  function reload() { if (profile) listMyAssigned(profile.uid).then(r => { setRows(r); setLoading(false) }) }
  // A document sent to me, or called back: the list follows without a refresh.
  useLiveSubmissions(reload)
  useEffect(() => { reload(); listForms().then(setForms) }, [profile])

  const formName = (ft: string) => {
    const f = forms.find(x => x.formType === ft)
    return f?.name || f?.title || ft
  }
  const myBlocks = (s: SubmissionSummary): DocSignature[] => (s.signatures ?? []).filter(x => x.assignedUid === profile?.uid)
  // Signing goes in order: a document waits here once the lines before mine
  // are signed — until then it is someone else's turn, not mine.
  const pendingRows = rows.filter(s => !s.voided && isMyTurn(s.signatures, profile?.uid ?? ''))
  const myTurn = (s: SubmissionSummary) => currentTurn(s.signatures)
  const doneRows = rows.filter(s => myBlocks(s).length > 0 && myBlocks(s).every(b => b.status === 'signed'))

  // Ten lines a page, as on ประวัติการพิมพ์ทั้งหมด.
  const donePager = usePagination(doneRows, { pageSize: 10, storageKey: 'pageSize:signedHistory', rememberKey: 'signInbox:donePage' })
  useRememberedScroll('signInbox', !loading)

  async function onSign(s: SubmissionSummary, blockId: string, blockLabel: string) {
    if (!profile?.signatureImage) {
      uiAlert('คุณยังไม่ได้อัปโหลดลายเซ็น — ไปที่หน้า “ข้อมูลของฉัน” เพื่ออัปโหลดก่อน แล้วจึงเซ็นได้')
      return
    }
    if (!(await uiConfirm(`ลายเซ็นของคุณจะถูกแปะลงเอกสาร`, { title: `เซ็นช่อง "${blockLabel}" ของเอกสาร ${s.docNumber} ?`, confirmText: 'เซ็น' }))) return
    try { await signDocument(s.id, blockId) }
    catch (e) { uiAlert(dbErrorMessage(e), { title: 'เซ็นไม่สำเร็จ' }); return }
    reload()
    // The signature is done; the requester — and whoever signs next — are told by email, best effort.
    void notifySigned(s.id, blockId)
  }

  // Not approved: back to the requester with the reason, and nobody waits on it any more.
  async function onReturn(s: SubmissionSummary, blockId: string) {
    const reason = await uiPrompt(`เอกสาร ${s.docNumber} จะกลับไปที่ผู้เบิกให้แก้ไข และแจ้งเหตุผลทางอีเมล`, {
      title: 'ส่งกลับให้แก้', placeholder: 'เช่น ยอดไม่ตรงกับใบเสร็จ', confirmText: 'ส่งกลับ', cancelText: 'ยกเลิก',
    })
    if (reason === null) return
    if (!reason.trim()) { uiAlert('กรุณาระบุเหตุผลที่ส่งกลับ'); return }
    try { await returnDocument(s.id, blockId, reason.trim()) }
    catch (e) { uiAlert(dbErrorMessage(e), { title: 'ส่งกลับไม่สำเร็จ' }); return }
    reload()
    void notifyReturned(s.id)
  }

  return (
    <div className="space-y-8">
      {/* ฟอร์มเอกสารรอเซ็น */}
      <div>
        <PageHeader
          icon={<Inbox size={20} />}
          title={
            <span className="inline-flex items-center gap-2">
              ฟอร์มเอกสารรอเซ็น
              {!loading && <Badge tone="amber">{pendingRows.length}</Badge>}
            </span>
          }
        />

        {!profile?.signatureImage && (
          <div className="mb-4 rounded-lg bg-ochre-50 px-4 py-3 text-sm text-ochre-700">
            คุณยังไม่ได้อัปโหลดลายเซ็น — <Link to="/profile" className="font-medium underline">ไปอัปโหลดที่หน้าข้อมูลของฉัน</Link> ก่อนจึงจะเซ็นได้
          </div>
        )}

        <div className={ui.tableCard}>
          <div className={ui.tableScroll}>
            <table className={ui.gridTable}>
              <thead className={ui.gridThead}>
                <tr>
                  <th className={ui.gridTh}>เอกสาร</th>
                  <th className={ui.gridTh}>ผู้ขอ</th>
                  <th className={ui.gridTh}>วันที่</th>
                  <th className={`${ui.gridTh} text-right`}>ยอด (บาท)</th>
                  <th className={ui.gridTh}>ช่องที่ต้องเซ็น</th>
                  <th className="px-4 py-3" aria-label="การจัดการ" />
                </tr>
              </thead>
              <tbody className={ui.gridTbody}>
                {pendingRows.map(r => {
                  const b = myTurn(r)
                  return (
                    <tr key={r.id} className={ui.tr}>
                      <td className={`${ui.gridTd} whitespace-nowrap`}><DocCell s={r} name={formName(r.formType)} /></td>
                      <td className={`${ui.gridTd} whitespace-nowrap`}><Requester s={r} /></td>
                      <td className={`${ui.gridTd} whitespace-nowrap`}><When at={r.createdAt} /></td>
                      <td className={`${ui.gridTd} whitespace-nowrap text-right font-medium tabular-nums text-stone-900`}>{formatMoney(submissionAmount(r))}</td>
                      <td className={`${ui.gridTd} whitespace-nowrap`}>{b?.blockLabel}</td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="flex items-center justify-end gap-2">
                          {/* The step the row waits for comes first and filled; looking, and sending back, are the quieter ones. */}
                          {b && <PrimaryAction label={`เซ็นช่อง ${b.blockLabel}`} short="เซ็นเอกสาร" icon={<Signature size={15} />} onClick={() => onSign(r, b.blockId, b.blockLabel)} />}
                          <ActionGroup>
                            <ActionGroupItem label="ดูเอกสาร" to={`/submission/${r.id}/preview`} icon={<Eye size={16} />} />
                            {b && <RowMenu items={[{ label: `ส่งกลับให้แก้ — ไม่อนุมัติช่อง ${b.blockLabel}`, icon: <Undo2 size={15} />, danger: true, onClick: () => onReturn(r, b.blockId) }]} />}
                          </ActionGroup>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {loading && <TableSkeleton cols={6} rows={4} />}
                {!loading && pendingRows.length === 0 && (
                  <EmptyRow colSpan={6} icon={<Inbox size={20} />}>ไม่มีเอกสารรอเซ็น</EmptyRow>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ประวัติที่ฉันเซ็น */}
      <div className="space-y-3">
        <h2 className={ui.cardTitle}>ประวัติที่ฉันเซ็น ({doneRows.length})</h2>
        <div className={ui.tableCard}>
          <div className={ui.tableScroll}>
            <table className={ui.gridTable}>
              <thead className={ui.gridThead}>
                <tr>
                  <th className={ui.gridTh}>เอกสาร</th>
                  <th className={ui.gridTh}>ผู้ขอ</th>
                  <th className={ui.gridTh}>ช่องที่เซ็น</th>
                  <th className={ui.gridTh}>วันที่เซ็น</th>
                  <th className="px-4 py-3" aria-label="การจัดการ" />
                </tr>
              </thead>
              <tbody className={ui.gridTbody}>
                {donePager.pageItems.map(r => {
                  const mine = myBlocks(r)
                  const lastSignedAt = Math.max(...mine.map(b => b.signedAt ?? 0))
                  return (
                    <tr key={r.id} className={ui.tr}>
                      <td className={`${ui.gridTd} whitespace-nowrap`}><DocCell s={r} name={formName(r.formType)} /></td>
                      <td className={`${ui.gridTd} whitespace-nowrap`}><Requester s={r} /></td>
                      <td className={ui.gridTd}>{mine.map(b => b.blockLabel).join(', ')}</td>
                      <td className={`${ui.gridTd} whitespace-nowrap`}>{lastSignedAt ? <When at={lastSignedAt} /> : <span className="text-stone-400">-</span>}</td>
                      <td className="whitespace-nowrap px-4 py-3.5">
                        <div className="flex items-center justify-end">
                          <ActionGroup>
                            <ActionGroupItem label="ดูเอกสาร" to={`/submission/${r.id}/preview`} icon={<Eye size={16} />} />
                          </ActionGroup>
                        </div>
                      </td>
                    </tr>
                  )
                })}
                {loading && <TableSkeleton cols={5} rows={3} />}
                {!loading && doneRows.length === 0 && (
                  <EmptyRow colSpan={5} icon={<Signature size={20} />}>ยังไม่มีเอกสารที่คุณเซ็น</EmptyRow>
                )}
              </tbody>
            </table>
          </div>
          {doneRows.length > 0 && (
            <Pagination page={donePager.page} pageCount={donePager.pageCount} pageSize={donePager.pageSize} from={donePager.from} to={donePager.to} total={donePager.total}
              onPage={donePager.setPage} onPageSize={donePager.setPageSize} />
          )}
        </div>
      </div>
    </div>
  )
}
