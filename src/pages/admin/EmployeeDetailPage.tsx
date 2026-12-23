import { uiAlert, uiConfirm } from '../../components/dialog/dialogService'
import EmptyRow from '../../components/EmptyRow'
import { PageSkeleton } from '../../components/TableSkeleton'
import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useGoBack } from '../../shared/useGoBack'
import { FileText, LockKeyhole, Pencil, Printer, Trash2, UserPen, UserRound } from 'lucide-react'
import { useAuth } from '../../auth/AuthProvider'
import { getProfileByUid } from '../../data/users'
import { listMySubmissions, submissionAmount, deleteSubmission, isSigned } from '../../data/submissions'
import { getVersionCounts, editLabel } from '../../data/versions'
import { listForms } from '../../data/formSettings'
import { listGroups } from '../../data/formGroups'
import { listCompanies } from '../../data/companies'
import { listAccessGroups } from '../../data/accessGroups'
import type { UserProfile, SubmissionSummary, FormSettings, Company, AccessGroup, FormGroup } from '../../types/schema'
import { formatDate } from '../../shared/date'
import type { Filters } from '../../shared/submissionFilter'
import { emptyFilters, applyFilters } from '../../shared/submissionFilter'
import { canManageLogin, isSuperAdmin, passwordState, PASSWORD_STATE, roleLabel, roleTone } from '../../shared/roles'
import { chainRows, chainLength } from '../../shared/revisionChain'
import { usePagination } from '../../shared/usePagination'
import { useRememberedScroll, useRememberedState } from '../../shared/rememberedView'
import SubmissionFilterBar from '../../components/SubmissionFilterBar'
import Pagination from '../../components/Pagination'
import { ActionGroup, ActionGroupItem } from '../../components/RowActions'
import ActionIconButton from '../../components/ActionIconButton'
import StatusBadge from '../../components/StatusBadge'
import CopyButton from '../../components/CopyButton'
import SignatureField from '../../components/SignatureField'
import SetPasswordModal from '../../components/SetPasswordModal'
import ChangeUsernameModal from '../../components/ChangeUsernameModal'
import { Badge, PageHeader, ui } from '../../components/ui'
import DocNumberCell from '../../components/DocNumberCell'
import { formatMoney } from '../../shared/money'
import { useLiveSubmissions } from '../../shared/liveSubmissions'

const HEADERS = [
  { label: 'เอกสาร', cls: '' },
  { label: 'วันที่', cls: '' },
  { label: 'ยอด (บาท)', cls: 'text-right' },
  { label: 'สถานะ', cls: '' },
  { label: '', cls: '' },
]

// One block of the page, drawn as a table: a header bar with what it is, then
// label | value cells ruled off from one another. Every block uses the same
// column widths, so the labels and the values line up from one block to the
// next. The rules are the gaps between cells over a grey ground, which keeps
// them one line thick without any per-cell border bookkeeping.
function DetailTable({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-px overflow-hidden rounded-lg border border-stone-200 bg-stone-200">
      <div className="flex min-h-[2.75rem] items-center bg-stone-100 px-4 py-1.5">
        <h2 className="text-sm font-semibold text-stone-900">{title}</h2>
      </div>
      {/* Label and value side by side; two pairs to a row once there is room. */}
      <dl className="grid grid-cols-[8.5rem_minmax(0,1fr)] gap-px lg:grid-cols-[9.5rem_minmax(0,1fr)_9.5rem_minmax(0,1fr)]">{children}</dl>
    </section>
  )
}
// A label cell and its value cell. `wide` lets the value take the rest of the
// row, for something too big to sit beside a label on a phone (the signature
// box): there the label becomes a row of its own above the value.
function Field({ label, children, wide }: { label: string; children: ReactNode; wide?: boolean }) {
  return (
    <>
      <dt className={`flex items-center bg-stone-50 px-4 py-3 text-sm font-medium text-stone-600 ${wide ? 'col-span-2 lg:col-span-1' : ''}`}>{label}</dt>
      <dd className={`min-w-0 break-words bg-white px-4 py-3 text-sm ${wide ? 'col-span-2 lg:col-span-3' : ''}`}>{children}</dd>
    </>
  )
}

export default function EmployeeDetailPage() {
  const { uid } = useParams()
  const goBack = useGoBack()
  const { profile: me, refresh } = useAuth()
  const [profile, setProfile] = useState<UserProfile | null>(null)
  const [subs, setSubs] = useState<SubmissionSummary[]>([])
  const [forms, setForms] = useState<FormSettings[]>([])
  const [companies, setCompanies] = useState<Company[]>([])
  const [groups, setGroups] = useState<AccessGroup[]>([])
  const [folders, setFolders] = useState<FormGroup[]>([])
  const [vcounts, setVcounts] = useState<Record<string, number>>({})
  // One memory per person: coming back from a document of Somchai's must not
  // land on Anucha's filters.
  const [filters, setFilters] = useRememberedState<Filters>(`employeeDocs:${uid}:filters`, emptyFilters)
  const [settingPassword, setSettingPassword] = useState(false)
  const [changingUsername, setChangingUsername] = useState(false)

  function loadProfile() { if (uid) getProfileByUid(uid).then(setProfile) }
  function loadSubs() { if (uid) listMySubmissions(uid).then(setSubs) }
  useLiveSubmissions(loadSubs)
  useEffect(() => {
    if (!uid) return
    loadProfile()
    loadSubs()
    getVersionCounts().then(setVcounts)
    listForms().then(setForms)
    listCompanies().then(setCompanies)
    listAccessGroups().then(setGroups)
    listGroups().then(setFolders)
  }, [uid])

  async function onDeleteSub(r: SubmissionSummary) {
    if (!(await uiConfirm(`ลบถาวร ยกเลิกไม่ได้`, { title: `ลบเอกสาร "${r.docNumber || 'ไม่มีเลขที่'}" ?`, tone: 'danger', confirmText: 'ลบ' }))) return
    try { await deleteSubmission(r.id); loadSubs() }
    catch { uiAlert('ลบเอกสารไม่สำเร็จ') }
  }
  function afterUsernameChange() {
    loadProfile()
    loadSubs()
    if (uid === me?.uid) refresh() // renamed themselves: the sidebar and session profile follow
  }

  const formName = (ft: string) => {
    const f = forms.find(x => x.formType === ft)
    return f?.name || f?.title || ft
  }
  const formGroup = (ft: string) => forms.find(f => f.formType === ft)?.groupId ?? folders[0]?.id
  const filtered = applyFilters(subs, filters, { formGroup, formName, groups: folders })
  // As on ประวัติการพิมพ์ทั้งหมด: a corrected document and its earlier rounds
  // are one line, ten lines a page.
  const chains = chainRows(filtered, subs)
  const pager = usePagination(chains, { pageSize: 10, storageKey: 'pageSize:employeeDocs', rememberKey: `employeeDocs:${uid}:page` })
  useRememberedScroll(`employeeDocs:${uid}`, !!profile)
  function changeFilters(f: Filters) { setFilters(f); pager.setPage(1) }

  if (!profile) return (
    <PageSkeleton />
  )

  const viewerIsSuper = isSuperAdmin(me)
  // Only the Super Admin may edit the Super Admin's account, rename usernames and set others' passwords.
  const canEdit = !isSuperAdmin(profile) || viewerIsSuper
  // Any admin can hand someone a new password (and a signature); only the Super
  // Admin touches the Super Admin's own account.
  const canManage = canManageLogin(me, profile)
  const canSetPassword = canManage && profile.uid !== me?.uid
  const name = `${profile.firstName} ${profile.lastName}`.trim()
  const pw = passwordState(profile)
  const company = companies.find(c => c.id === profile.companyId)
  const details: { label: string; value?: string | null }[] = [
    { label: 'รหัสพนักงาน', value: profile.employeeId },
    { label: 'แผนก', value: profile.department },
    { label: 'บริษัท', value: company?.shortName || company?.name },
    { label: 'อีเมล', value: profile.email },
    { label: 'กลุ่มการเข้าถึง', value: groups.find(g => g.id === profile.accessGroup)?.name },
  ]

  return (
    <div>
      <PageHeader
        icon={<UserRound size={20} />}
        title={<>{name || 'ข้อมูลพนักงาน'}{profile.nickname && <span className="ml-2 text-base font-normal text-stone-500">({profile.nickname})</span>}</>}
        subtitle={profile.position || undefined}
        onBack={() => goBack('/admin/employees')}
        actions={canEdit && (
          <Link to={`/admin/employees/${profile.uid}/edit`} className={ui.btnPrimary}>
            <Pencil size={16} /> แก้ไขข้อมูล
          </Link>
        )}
      />

      {/* Three tables on one card, their columns lined up. The details are an
          even number of cells (five and the role) so the last row is full. */}
      <div className={`${ui.card} mb-8 space-y-5`}>
        <DetailTable title="ข้อมูลพนักงาน">
          {details.map(d => (
            <Field key={d.label} label={d.label}>
              <span className={d.value ? 'text-stone-900' : 'text-stone-400'}>{d.value || '—'}</span>
            </Field>
          ))}
          <Field label="สิทธิ์การใช้งาน">
            <span className="flex flex-wrap gap-1.5">
              <Badge tone={roleTone(profile)}>{roleLabel(profile)}</Badge>
              {profile.centralStatus === 'resigned' && <Badge tone="amber">ลาออกแล้ว</Badge>}
            </span>
          </Field>
        </DetailTable>

        {/* Each action sits in the cell of what it changes, as an icon alone:
            its wording is the tooltip and the label a screen reader reads. */}
        <DetailTable title="เข้าสู่ระบบ">
          <Field label="ชื่อผู้ใช้">
            <span className="flex items-center gap-1 font-mono text-stone-900">
              {profile.employeeId}
              <CopyButton value={profile.employeeId} label="คัดลอกชื่อผู้ใช้" />
              {viewerIsSuper && <ActionIconButton label="แก้ชื่อผู้ใช้" icon={<UserPen size={16} />} onClick={() => setChangingUsername(true)} />}
            </span>
          </Field>
          <Field label="รหัสผ่าน">
            <span className="flex flex-wrap items-center gap-1.5">
              {pw === 'default'
                ? <><span className="font-mono text-stone-900">{profile.employeeId}</span><CopyButton value={profile.employeeId} label="คัดลอกรหัสผ่าน" /></>
                : <span className="font-mono text-stone-400">••••••</span>}
              <Badge tone={PASSWORD_STATE[pw].tone}>{PASSWORD_STATE[pw].label}</Badge>
              {canSetPassword && <ActionIconButton label="ตั้งรหัสผ่านใหม่" icon={<LockKeyhole size={16} />} onClick={() => setSettingPassword(true)} />}
            </span>
          </Field>
        </DetailTable>

        {/* An admin can put a signature on the account so the person can sign online. */}
        <DetailTable title="ลายเซ็น">
          <Field label="รูปลายเซ็น" wide>
            <SignatureField uid={profile.uid} signature={profile.signatureImage} canEdit={canManage} onChanged={loadProfile} />
          </Field>
        </DetailTable>
      </div>

      {/* Their documents — the filter bar sits on the table it filters */}
      <section>
        <h2 className="mb-3 text-sm font-semibold text-stone-900">เอกสาร</h2>
        <div className={ui.tableCard}>
          <div className="border-b border-stone-100 p-3">
            <SubmissionFilterBar value={filters} onChange={changeFilters} forms={forms} groups={folders} formGroup={formGroup}
              resultCount={chains.length} total={chainRows(subs).length} />
          </div>
          <div className={ui.tableScroll}>
            <table className={ui.table}>
              <thead className={ui.thead}>
                <tr>{HEADERS.map(h => <th key={h.label} className={`${ui.th} ${h.cls}`}>{h.label}</th>)}</tr>
              </thead>
              <tbody className={ui.tbody}>
                {pager.pageItems.map(({ latest: r, older }) => (
                  <tr key={r.id} className={ui.tr}>
                    <td className={`${ui.td} whitespace-nowrap`}>
                      {/* The form's name over its number, as on the history pages */}
                      <div className="flex items-center gap-1.5">
                        <span className="max-w-[260px] truncate font-medium text-stone-900" title={formName(r.formType)}>{formName(r.formType)}</span>
                        {older.length > 0 && (
                          <span className="rounded-md border border-stone-200 px-1.5 text-[11px] font-medium text-stone-600" title="จำนวนฉบับรวมฉบับแก้ไข">
                            {chainLength({ latest: r, older })} ฉบับ
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 text-[12px] tabular-nums text-stone-500"><DocNumberCell sub={r} /></div>
                    </td>
                    <td className={`${ui.td} whitespace-nowrap`}>{formatDate(r.createdAt)}</td>
                    <td className={`${ui.td} whitespace-nowrap text-right font-semibold tabular-nums text-stone-900`}>{formatMoney(submissionAmount(r))}</td>
                    <td className={`${ui.td} whitespace-nowrap`}>
                      <StatusBadge sub={r} note={editLabel(r, vcounts) || undefined} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-2">
                      <div className="flex items-center justify-end gap-2">
                        <ActionGroup>
                          {!r.voided && !isSigned(r) && <ActionGroupItem label="แก้ไขเอกสาร" to={`/submission/${r.id}`} icon={<Pencil size={15} />} />}
                          <ActionGroupItem label="ดูเอกสาร / สั่งพิมพ์" to={`/submission/${r.id}/preview`} icon={<Printer size={15} />} />
                        </ActionGroup>
                        <ActionIconButton label={`ลบเอกสาร ${r.docNumber}`} tone="red" icon={<Trash2 size={16} />} onClick={() => onDeleteSub(r)} />
                      </div>
                    </td>
                  </tr>
                ))}
                {chains.length === 0 && (
                  <EmptyRow colSpan={HEADERS.length} icon={<FileText size={20} />}>

                    {subs.length === 0 ? 'ยังไม่มีเอกสาร' : 'ไม่พบเอกสารที่ตรงกับตัวกรอง'}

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
      </section>

      {settingPassword && <SetPasswordModal profile={profile} onClose={() => setSettingPassword(false)} onDone={loadProfile} />}
      {changingUsername && <ChangeUsernameModal profile={profile} onClose={() => setChangingUsername(false)} onDone={afterUsernameChange} />}
    </div>
  )
}
