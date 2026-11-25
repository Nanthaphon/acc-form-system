import { uiAlert } from '../../components/dialog/dialogService'
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { useGoBack } from '../../shared/useGoBack'
import { AtSign, Lock, Save, UserPen } from 'lucide-react'
import type { ReactNode } from 'react'
import { useAuth } from '../../auth/AuthProvider'
import { getProfileByUid, updateProfile } from '../../data/users'
import { listCompanies } from '../../data/companies'
import { listAccessGroups } from '../../data/accessGroups'
import { loadOptionLists, NO_OPTIONS } from '../../data/fieldOptions'
import OptionInput from '../../components/OptionInput'
import { dbErrorMessage, EMAIL_NOT_SAVED } from '../../shared/dbError'
import { emailProblem, normalizeEmail } from '../../shared/emailAddress'
import { isSuperAdmin, roleLabel, ROLE_OPTIONS } from '../../shared/roles'
import ChangeUsernameModal from '../../components/ChangeUsernameModal'
import SelectMenu from '../../components/SelectMenu'
import { PageHeader, ui } from '../../components/ui'
import type { Company, UserProfile, AccessGroup } from '../../types/schema'

// A row of the form: what it is about on the left, its fields two by two on the right.
function FormRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grid gap-4 px-6 py-6 lg:grid-cols-[12rem_minmax(0,1fr)] lg:gap-8">
      <h2 className="text-sm font-semibold text-stone-900 lg:pt-2">{title}</h2>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">{children}</div>
    </div>
  )
}
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="min-w-0"><label className={ui.label}>{label}</label>{children}</div>
}

export default function EditEmployeePage() {
  const { uid } = useParams<{ uid: string }>()
  const goBack = useGoBack()
  const { profile: me, refresh } = useAuth()
  const [companies, setCompanies] = useState<Company[]>([])
  const [groups, setGroups] = useState<AccessGroup[]>([])
  const [lists, setLists] = useState(NO_OPTIONS)
  const [f, setF] = useState<UserProfile | null>(null)
  const [saving, setSaving] = useState(false)
  const [changingUsername, setChangingUsername] = useState(false)

  useEffect(() => { listCompanies().then(setCompanies); listAccessGroups().then(setGroups); loadOptionLists().then(setLists) }, [])
  useEffect(() => {
    if (!uid) return
    getProfileByUid(uid).then(p => setF(p))
  }, [uid])

  const set = (k: keyof UserProfile, v: string) => setF(prev => prev ? { ...prev, [k]: v } : prev)

  const viewerIsSuper = isSuperAdmin(me)
  const targetIsSuper = isSuperAdmin(f)
  // Changing your own role takes effect immediately and can leave nobody with
  // admin rights, so it is only ever done to someone else.
  const isSelf = f?.uid === me?.uid
  // The Super Admin's account can be changed only by the Super Admin (the database enforces it too).
  const readOnly = targetIsSuper && !viewerIsSuper

  // The rename is saved on its own; keep any unsaved edits in the form and just take the new username.
  function afterUsernameChange(newUsername: string) {
    setF(prev => prev ? { ...prev, employeeId: newUsername } : prev)
    if (uid === me?.uid) refresh()
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!uid || !f || readOnly) return
    const mailIssue = emailProblem(f.email)
    if (mailIssue) {
      uiAlert(mailIssue, { title: 'ข้อมูลไม่ถูกต้อง' })
      return
    }
    setSaving(true)
    try {
      const { emailSkipped } = await updateProfile(uid, {
        firstName: f.firstName, lastName: f.lastName, nickname: f.nickname ?? '', position: f.position,
        department: f.department, companyId: f.companyId, defaultJob: f.defaultJob,
        bankAccount: f.bankAccount, accessGroup: f.accessGroup,
        // Absent when the database has no email column yet — then nothing is sent for it.
        ...(f.email !== undefined ? { email: normalizeEmail(f.email) || null } : {}),
        ...(targetIsSuper || isSelf ? {} : { role: f.role }),
      })
      if (emailSkipped) uiAlert(EMAIL_NOT_SAVED, { title: 'บันทึกแล้ว ยกเว้นอีเมล' })
      else uiAlert('บันทึกข้อมูลพนักงานแล้ว', { tone: 'success' })
      goBack('/admin/employees')
    } catch (err) {
      uiAlert(dbErrorMessage(err), { title: 'บันทึกไม่สำเร็จ' })
    } finally {
      setSaving(false)
    }
  }

  if (!f) return (
    <div className="animate-pulse space-y-4">
      <div className="h-10 w-72 rounded-lg bg-stone-200" />
      <div className="h-96 rounded-2xl bg-stone-100" />
    </div>
  )

  const fullName = `${f.firstName} ${f.lastName}`.trim()

  return (
    <div>
      <PageHeader
        icon={<UserPen size={20} />}
        title="แก้ไขข้อมูลพนักงาน"
        subtitle={fullName || 'พนักงาน'}
        onBack={() => goBack('/admin/employees')}
        // Save stays in sight at the top, however far down the form is filled.
        actions={
          <>
            <button type="button" onClick={() => goBack('/admin/employees')} className={ui.btnSecondary}>ยกเลิก</button>
            <button type="submit" form="employee-form" disabled={saving || readOnly} className={ui.btnPrimary}>
              <Save size={16} /> {saving ? 'กำลังบันทึก...' : 'บันทึก'}
            </button>
          </>
        }
      />

      {readOnly && (
        <div className="mb-4 flex items-center gap-2 rounded-lg border border-ochre-200 bg-ochre-50 px-4 py-3 text-sm text-ochre-700">
          <Lock size={16} className="shrink-0" /> บัญชี Super Admin แก้ไขได้เฉพาะ Super Admin
        </div>
      )}

      {/* One card, a row per subject: its name on the left, its fields on the
          right — no summary card repeating what the fields already say. */}
      <form id="employee-form" onSubmit={submit} className={`${ui.card} !p-0`}>
        <fieldset disabled={readOnly} className="divide-y divide-stone-100">
          <FormRow title="เข้าสู่ระบบ">
            <Field label="รหัสพนักงาน (ชื่อผู้ใช้)">
              <div className="flex gap-2">
                <input className={`${ui.input} font-mono`} value={f.employeeId} disabled />
                {viewerIsSuper && (
                  <button type="button" className={`${ui.btnSecondary} shrink-0`} onClick={() => setChangingUsername(true)}>
                    <AtSign size={16} /> เปลี่ยน
                  </button>
                )}
              </div>
            </Field>
            <Field label="อีเมล">
              <input type="email" className={ui.input} value={f.email ?? ''} onChange={e => set('email', e.target.value)} />
            </Field>
          </FormRow>

          <FormRow title="ข้อมูลส่วนตัว">
            <Field label="ชื่อ"><input className={ui.input} value={f.firstName} onChange={e => set('firstName', e.target.value)} /></Field>
            <Field label="นามสกุล"><input className={ui.input} value={f.lastName} onChange={e => set('lastName', e.target.value)} /></Field>
            <Field label="ชื่อเล่น"><input className={ui.input} value={f.nickname ?? ''} onChange={e => set('nickname', e.target.value)} /></Field>
            <Field label="ตำแหน่ง"><OptionInput className={ui.input} value={f.position} options={lists.position} onChange={v => set('position', v)} /></Field>
          </FormRow>

          <FormRow title="สังกัดและสิทธิ์">
            <Field label="บริษัท">
              <SelectMenu ariaLabel="บริษัท" className={ui.input} value={f.companyId} onChange={v => set('companyId', v)}
                options={[{ value: '', label: 'เลือกบริษัท' }, ...companies.map(c => ({ value: c.id, label: c.name }))]} />
            </Field>
            <Field label="แผนก"><OptionInput className={ui.input} value={f.department} options={lists.department} onChange={v => set('department', v)} /></Field>
            <Field label="กลุ่มการเข้าถึง">
              <SelectMenu ariaLabel="กลุ่มการเข้าถึง" className={ui.input} value={f.accessGroup ?? ''} onChange={v => set('accessGroup', v)}
                options={[{ value: '', label: 'ไม่ระบุ' }, ...groups.map(g => ({ value: g.id, label: g.name }))]} />
            </Field>
            <Field label="สิทธิ์การใช้งาน">
              {targetIsSuper || isSelf ? (
                <input className={ui.input} value={roleLabel(f)} disabled
                  title={targetIsSuper ? 'สิทธิ์ของ Super Admin เปลี่ยนไม่ได้' : 'เปลี่ยนสิทธิ์ของตัวเองไม่ได้'} />
              ) : (
                <SelectMenu ariaLabel="สิทธิ์การใช้งาน" className={ui.input} value={f.role} onChange={v => set('role', v)}
                  options={ROLE_OPTIONS.map(o => ({ value: o.value, label: o.label }))} />
              )}
            </Field>
          </FormRow>
        </fieldset>
      </form>

      {changingUsername && <ChangeUsernameModal profile={f} onClose={() => setChangingUsername(false)} onDone={afterUsernameChange} />}
    </div>
  )
}
