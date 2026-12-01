import { Check, Clock3, Undo2 } from 'lucide-react'
import type { DocSignature, ReturnInfo } from '../types/schema'
import { signQueue } from '../data/signOrder'
import { formatDateTime } from '../shared/date'

// The signing order of a document, left to right: who has signed, whose turn
// it is now, who comes after — so where a document is held up reads at a glance.
// Sent back: who sent it, and why.
export default function SignQueue({ signatures, returned }: { signatures?: DocSignature[]; returned?: ReturnInfo | null }) {
  const queue = signQueue(signatures)
  const back = returned && !queue.some(q => q.state !== 'signed') ? returned : null
  if (!queue.length && !back) return null
  return (
    <div className="no-print mb-4 rounded-xl border border-stone-200 bg-white px-4 py-3">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-2 text-sm" aria-label="ลำดับการเซ็น">
        {queue.map(({ line, state }, i) => (
          <li key={line.blockId} className="flex items-center gap-2">
            {i > 0 && <span aria-hidden className="text-stone-300">→</span>}
            <span className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 ${
              state === 'now' ? 'bg-ochre-50 text-ochre-700 ring-1 ring-ochre-200' : state === 'signed' ? 'text-stone-700' : 'text-stone-400'
            }`}>
              {state === 'signed' ? <Check size={14} className="text-olive-600" /> : state === 'now' ? <Clock3 size={14} /> : <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-stone-300" />}
              <span className="font-medium">{line.blockLabel}</span>
              {line.assignedName && <span>· {line.assignedName}</span>}
              <span className="text-xs">
                {state === 'signed' ? (line.signedAt ? `· ${formatDateTime(line.signedAt)}` : '') : state === 'now' ? '· กำลังรอ' : '· รอคิว'}
              </span>
            </span>
          </li>
        ))}
      </ol>
      {back && (
        <p className="mt-2 flex items-start gap-1.5 text-sm text-brick-700">
          <Undo2 size={15} className="mt-0.5 shrink-0" />
          <span>ถูกส่งกลับโดย {back.byName || '—'} ({back.blockLabel}) · {formatDateTime(back.at)} — {back.reason}</span>
        </p>
      )}
    </div>
  )
}
