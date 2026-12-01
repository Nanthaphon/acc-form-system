import { useState } from 'react'
import { AlertTriangle, FileSpreadsheet, X } from 'lucide-react'
import type { ExpenseRow, FormColumn } from '../../types/schema'
import { grandTotal } from './calc'
import type { ImportResult } from './rowImport'
import { formatMoney } from '../../shared/money'
import { ui } from '../../components/ui'

const SHOW_ISSUES = 8

// What a paste or a file is about to put in the table — how many lines, what
// they come to, and anything that could not be read — before it goes in.
// Nothing is saved: the lines go into the form, to be checked and saved as usual.
export default function ImportRowsModal({ columns, result, hasRows, onConfirm, onClose }: {
  columns: FormColumn[]
  result: ImportResult
  /** The table already has lines typed in. */
  hasRows: boolean
  onConfirm: (rows: ExpenseRow[], mode: 'replace' | 'append') => void
  onClose: () => void
}) {
  const [mode, setMode] = useState<'replace' | 'append'>('append')
  const total = grandTotal(columns, result.rows)
  const more = result.issues.length - SHOW_ISSUES

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40">
      <div className="flex min-h-full items-center justify-center p-4" onClick={onClose}>
        <div role="dialog" aria-modal="true" aria-label="นำข้อมูลเข้าตาราง" onClick={e => e.stopPropagation()}
          className="w-full max-w-lg rounded-lg border border-stone-200 bg-white shadow-2xl">
          <div className="flex items-center gap-3 border-b border-stone-100 px-5 py-4">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-stone-100 text-stone-600"><FileSpreadsheet size={18} /></span>
            <h2 className="flex-1 text-base font-semibold text-stone-900">นำข้อมูลเข้าตาราง</h2>
            <button type="button" onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-600"><X size={18} /></button>
          </div>

          <div className="space-y-4 px-5 py-4 text-sm">
            {result.rows.length === 0 ? (
              <p className="text-stone-600">ไม่พบรายการที่อ่านได้ — ตรวจว่าก๊อปแถวข้อมูลมาด้วย</p>
            ) : (
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-stone-700">จะเพิ่ม <span className="font-semibold text-stone-900">{result.rows.length}</span> รายการ</span>
                <span className="text-stone-500">ยอดรวม <span className="font-semibold tabular-nums text-stone-900">{formatMoney(total)}</span> บาท</span>
              </div>
            )}
            {result.columns.length > 0 && (
              <p className="text-xs text-stone-500">คอลัมน์: {result.columns.join(' · ')}</p>
            )}

            {result.issues.length > 0 && (
              <div className="rounded-lg border border-ochre-200 bg-ochre-50 px-3 py-2.5 text-ochre-700">
                <div className="mb-1.5 flex items-center gap-1.5 font-medium"><AlertTriangle size={15} /> ตรวจ {result.issues.length} จุดหลังเติม</div>
                <ul className="space-y-0.5 text-xs">
                  {result.issues.slice(0, SHOW_ISSUES).map((x, i) => (
                    <li key={i}>รายการที่ {x.line} · {x.column}: {x.message}</li>
                  ))}
                  {more > 0 && <li>และอีก {more} จุด</li>}
                </ul>
              </div>
            )}

            {hasRows && result.rows.length > 0 && (
              <div role="radiogroup" aria-label="รายการเดิมในตาราง" className="flex rounded-lg bg-stone-100 p-0.5 text-xs">
                {([['append', 'ต่อท้ายรายการเดิม'], ['replace', 'แทนที่รายการเดิม']] as const).map(([v, text]) => (
                  <button key={v} type="button" role="radio" aria-checked={mode === v} onClick={() => setMode(v)}
                    className={`flex-1 rounded-md px-2.5 py-1.5 font-medium transition-colors ${mode === v ? 'bg-white text-stone-900 shadow-sm' : 'text-stone-500 hover:text-stone-800'}`}>
                    {text}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 border-t border-stone-100 bg-stone-50 px-5 py-3">
            <button type="button" onClick={onClose} className={ui.btnSecondary}>ยกเลิก</button>
            <button type="button" disabled={!result.rows.length} onClick={() => onConfirm(result.rows, mode)} className={ui.btnPrimary}>
              เติมลงตาราง
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
