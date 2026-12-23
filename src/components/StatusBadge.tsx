import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Ban, Check, Undo2 } from 'lucide-react'
import { signQueue } from '../data/signOrder'
import type { LineState } from '../data/signOrder'
import type { SubmissionSummary } from '../types/schema'
import { subStatus, statusLabel, listSigners } from '../data/submissions'
import { formatDateTime } from '../shared/date'

interface TooltipPos {
  x: number
  y: number
  placement: 'top' | 'bottom'
}

// Nicknames by uid, from the signer list (cached) — people often know each other
// only by nickname. Loaded on the first hover and kept for the rest of the page.
let nicknames: Map<string, string> | null = null
function loadNicknames(): Promise<Map<string, string>> {
  if (nicknames) return Promise.resolve(nicknames)
  return listSigners().then(list => {
    nicknames = new Map(list.filter(s => s.nickname).map(s => [s.uid, s.nickname!]))
    return nicknames
  })
}

function pendingCountText(count: number): string {
  return `เหลือ ${count} คน`
}

// One step of the line-up: a signed line, the one waited on now, one still to
// come — and the ends a document can reach besides: put back to the requester,
// cancelled, or only saved so far (nobody asked yet).
type Step = LineState | 'returned' | 'void' | 'draft'

const DOT = 'flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full'

function Dot({ step }: { step: Step }) {
  switch (step) {
    case 'signed': return <span data-step={step} className={`${DOT} bg-olive-600 text-white`}><Check size={11} strokeWidth={3} /></span>
    case 'now': return <span data-step={step} className={`${DOT} border-2 border-ochre-500 bg-white`}><span className="h-1.5 w-1.5 rounded-full bg-ochre-500" /></span>
    case 'returned': return <span data-step={step} className={`${DOT} bg-brick-500 text-white`}><Undo2 size={11} strokeWidth={3} /></span>
    case 'void': return <span data-step={step} className={`${DOT} border-2 border-stone-300 bg-stone-100 text-stone-500`}><Ban size={10} strokeWidth={2.6} /></span>
    default: return <span data-step={step} className={`${DOT} border-2 border-stone-300 bg-white`} />
  }
}

// The steps a document has been through, in signing order. The requester's own
// signature is the first one; a document nobody else was asked to sign is that
// single step. After a return only the signed lines are left, so the line that
// sent it back is the step added at the end.
function stepsOf(sub: SubmissionSummary, st: ReturnType<typeof subStatus>): Step[] {
  if (st === 'void') return ['void']
  const queue = signQueue(sub.signatures).map(x => x.state)
  if (st === 'returned') return [...queue, 'returned']
  return queue.length > 0 ? queue : ['draft']
}

// Status of a document as steps — signed, now, still to come — with one line
// saying where it stands. While waiting for signatures, hovering it lists who
// still hasn't signed; on a cancelled one, why, and what replaced it.
export default function StatusBadge({ sub, note }: { sub: SubmissionSummary; note?: string }) {
  const st = subStatus(sub)
  const steps = stepsOf(sub, st)
  const tone = st === 'returned' ? 'text-brick-700' : st === 'void' ? 'text-stone-500' : 'text-stone-600'
  const ref = useRef<HTMLSpanElement>(null)
  const [pos, setPos] = useState<TooltipPos | null>(null)
  const [nicks, setNicks] = useState(nicknames)

  const pending = (sub.signatures ?? []).filter(x => x.status !== 'signed')
  const voided = st === 'void' ? sub.voided : null
  const returned = st === 'returned' ? sub.returned : null
  // Signing goes in order: the whole line-up, signed, now and still to come.
  const queue = signQueue(sub.signatures)
  // Signed ones too: hovering shows who signed, and when.
  const hasTip = (st === 'pending' && pending.length > 0) || (st === 'signed' && queue.length > 0) || !!voided || !!returned

  function show() {
    if (!nicks) loadNicknames().then(setNicks, () => {})
    const r = ref.current?.getBoundingClientRect()
    if (r) {
      const placement = r.top < 140 ? 'bottom' : 'top'
      const x = Math.min(Math.max(r.left + r.width / 2, 150), window.innerWidth - 150)
      setPos({ x, y: placement === 'top' ? r.top - 10 : r.bottom + 10, placement })
    }
  }
  const hide = () => setPos(null)

  return (
    <span
      ref={ref}
      onMouseEnter={hasTip ? show : undefined}
      onMouseLeave={hasTip ? hide : undefined}
      className={`inline-flex flex-col items-start gap-1.5${hasTip ? ' cursor-help' : ''}`}
    >
      <span aria-hidden className="flex items-center">
        {steps.map((step, i) => (
          <span key={i} className="flex items-center">
            {i > 0 && <span className={`h-0.5 w-3.5 ${steps[i - 1] === 'signed' ? 'bg-olive-600' : 'bg-stone-300'}`} />}
            <Dot step={step} />
          </span>
        ))}
      </span>
      <span className={`whitespace-nowrap text-[12px] leading-4 ${tone}`}>
        <span>{statusLabel(sub)}</span>
        {note && <span title="จำนวนครั้งที่แก้ไขหลังบันทึก"> · {note}</span>}
      </span>
      {hasTip && pos && createPortal(
        <div
          style={{
            position: 'fixed',
            left: pos.x,
            top: pos.y,
            transform: pos.placement === 'top' ? 'translate(-50%,-100%)' : 'translate(-50%,0)',
          }}
          className="pointer-events-none z-[200] w-[300px] rounded-lg border border-stone-200 bg-white p-3 text-left text-xs text-stone-700 shadow-[0_16px_40px_rgba(15,23,42,0.16)]"
        >
          {returned ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 border-b border-stone-100 pb-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600"><Undo2 size={15} strokeWidth={2.2} /></span>
                <div className="min-w-0">
                  <div className="font-semibold text-stone-900">ถูกส่งกลับให้แก้</div>
                  <div className="text-[11px] text-stone-500">{returned.byName || '—'} ({returned.blockLabel}) · {formatDateTime(returned.at)}</div>
                </div>
              </div>
              <div className="whitespace-pre-wrap rounded-md bg-stone-50 px-2 py-1.5"><span className="text-stone-500">เหตุผล: </span>{returned.reason}</div>
            </div>
          ) : voided ? (
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 border-b border-stone-100 pb-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-600"><Ban size={15} strokeWidth={2.2} /></span>
                <div className="min-w-0">
                  <div className="font-semibold text-stone-900">ยกเลิกเอกสารแล้ว</div>
                  <div className="text-[11px] text-stone-500">{voided.byName || '—'} · {formatDateTime(voided.at)}</div>
                </div>
              </div>
              <div className="whitespace-pre-wrap rounded-md bg-stone-50 px-2 py-1.5"><span className="text-stone-500">เหตุผล: </span>{voided.reason}</div>
              {voided.replacedByNumber && (
                <div className="rounded-md bg-stone-50 px-2 py-1.5 text-stone-700">ฉบับแก้ไข: <span className="font-medium tabular-nums">{voided.replacedByNumber}</span></div>
              )}
            </div>
          ) : <>
          {/* The same steps as in the table, as a timeline: who, and when or where it stands. */}
          <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
            <span className="text-sm font-semibold text-stone-900">ลำดับการเซ็น</span>
            <span className="text-[11px] text-stone-500">{pending.length > 0 ? pendingCountText(pending.length) : `เซ็นแล้ว ${queue.length} คน`}</span>
          </div>
          <ol className="px-1">
            {queue.map(({ line: x, state }, i) => (
              <li key={i} className="flex gap-2.5">
                <div className="flex flex-col items-center">
                  <Dot step={state} />
                  {i < queue.length - 1 && <span className={`my-0.5 w-0.5 flex-1 ${state === 'signed' ? 'bg-olive-600' : 'bg-stone-200'}`} />}
                </div>
                <div className={`flex min-w-0 flex-1 items-start justify-between gap-3 ${i < queue.length - 1 ? 'pb-3' : ''}`}>
                  <div className="min-w-0">
                    <div className="truncate text-[11px] leading-4 text-stone-500">{x.blockLabel}</div>
                    <div className={`truncate leading-5 ${state === 'queued' ? 'text-stone-500' : 'font-medium text-stone-900'}`}>{x.assignedName || 'ยังไม่ได้เลือกชื่อ'}
                      {x.assignedName && nicks?.get(x.assignedUid) && <span className="ml-1 font-normal text-stone-500">({nicks.get(x.assignedUid)})</span>}
                    </div>
                  </div>
                  <span className={`shrink-0 pt-0.5 text-[11px] leading-4 ${state === 'now' ? 'font-semibold text-ochre-700' : 'text-stone-500'}`}>
                    {state === 'signed' ? (x.signedAt ? formatDateTime(x.signedAt) : 'เซ็นแล้ว') : state === 'now' ? 'กำลังรอ' : 'รอคิว'}
                  </span>
                </div>
              </li>
            ))}
          </ol>
          </>}
          <span
            className={
              pos.placement === 'top'
                ? 'absolute left-1/2 top-full h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 border-b border-r border-stone-200 bg-white'
                : 'absolute bottom-full left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rotate-45 border-l border-t border-stone-200 bg-white'
            }
          />
        </div>,
        document.body,
      )}
    </span>
  )
}
