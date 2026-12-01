import { useState } from 'react'
import type { FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { fromState } from '../shared/returnPath'
import { BookOpen, Info, LogIn } from 'lucide-react'
import { loginWithEmployeeId } from '../data/auth'
import { Spinner } from '../components/Spinner'
import { EMPLOYEE_MANUAL } from '../shared/manual'
import { FEATURES } from '../shared/features'

const inputCls = 'w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm text-stone-900 placeholder:text-stone-400 focus:border-clay-500 focus:outline-none focus:ring-2 focus:ring-clay-100 disabled:bg-stone-50'

export default function LoginPage() {
  const [employeeId, setEmployeeId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const nav = useNavigate()
  const { state } = useLocation()

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (loading) return
    setError('')
    setLoading(true)
    try {
      await loginWithEmployeeId(employeeId, password)
      nav(fromState(state), { replace: true })
    } catch {
      setError('รหัสพนักงานหรือรหัสผ่านไม่ถูกต้อง')
      setLoading(false) // stay on the page; on success we navigate away
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-sand-50 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-stone-200 bg-white p-8 shadow-sm">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <img src="/logo.webp" alt="" className="h-16 w-16 object-contain" />
          <div>
            <h1 className="text-lg font-semibold text-stone-900">Acc Documents</h1>
            <p className="mt-0.5 text-sm text-stone-500">เข้าสู่ระบบเพื่อใช้งาน</p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-500">รหัสพนักงาน</label>
            <input
              className={inputCls}
              placeholder="เช่น 1010122"
              autoFocus
              disabled={loading}
              value={employeeId}
              onChange={e => setEmployeeId(e.target.value)}
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-medium text-stone-500">รหัสผ่าน</label>
            <input
              className={inputCls}
              type="password"
              placeholder="รหัสผ่าน"
              disabled={loading}
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
          </div>

          {error && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-brick-700">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-clay-600 py-2.5 text-sm font-medium text-white transition hover:bg-clay-700 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {loading ? <><Spinner size={16} /> กำลังเข้าสู่ระบบ...</> : <><LogIn size={16} /> เข้าสู่ระบบ</>}
          </button>
        </form>

        {/* Accounts are made from the employee list with the employee ID as both
            username and first password; the first sign-in asks for a new one. */}
        <p className="mt-5 flex items-start gap-2 rounded-lg border border-clay-100 bg-clay-50/60 px-3.5 py-3 text-sm text-clay-800">
          <Info size={16} className="mt-0.5 shrink-0 text-clay-600" />
          <span>เข้าครั้งแรก ใช้รหัสพนักงานเป็นทั้งชื่อผู้ใช้และรหัสผ่าน แล้วระบบจะให้ตั้งรหัสใหม่</span>
        </p>

        {/* First day: the manual is reachable before signing in, too (while it is up to date). */}
        {FEATURES.manual && (
          <a
            href={EMPLOYEE_MANUAL.pdf}
            target="_blank"
            rel="noreferrer"
            className="mt-5 flex items-center justify-center gap-1.5 text-sm text-clay-700 hover:underline"
          >
            <BookOpen size={15} /> คู่มือการใช้งาน (PDF)
          </a>
        )}
      </div>
    </div>
  )
}
