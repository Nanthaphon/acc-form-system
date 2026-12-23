import { uiAlert, uiConfirm } from './dialog/dialogService'
import { useState } from 'react'
import { Check, CheckCircle2, Clock3, Eraser, PenLine, Send, Signature, X } from 'lucide-react'
import type { SubmissionSummary, FormSettings, DocSignature } from '../types/schema'
import { formSignatureBlocks } from '../types/schema'
import { assignSigners, canRemoveSignature, signBlockAsSelf, signDocument, unsignDocument } from '../data/submissions'
import { notifySigners, notifySummary } from '../data/notify'
import type { Signer } from '../data/submissions'
import { dbErrorMessage } from '../shared/dbError'
import { formatDateTime } from '../shared/date'
import SignerSelect from './SignerSelect'
import OwnSignatureToggle from './OwnSignatureToggle'
import { Spinner } from './Spinner'
import { useAuth } from '../auth/AuthProvider'
import { recallSigner, rememberSigners } from '../shared/lastSigners'
import { ui } from './ui'

interface Props {
  submission: SubmissionSummary
  settings: FormSettings          // for signatureBlocks
  signers: Signer[]
  currentUid: string
  currentName: string
  currentSignature?: string | null
  /** Admins: sign any line at once (เซ็นตรงนี้), not only their own. */
  canSignAny?: boolean
  onClose: () => void
  onDone: () => void              // reload the list after sending
}

// The small button at the end of a signer line.
const ROW_BTN = 'inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60'

// The number of a step on the rail, or a tick once its line is signed.
function Rail({ n, signed, last }: { n: number; signed: boolean; last: boolean }) {
  return (
    <div className="flex flex-col items-center">
      <span aria-hidden className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
        signed ? 'bg-olive-600 text-white' : 'border-2 border-stone-300 bg-white text-stone-600'
      }`}>
        {signed ? <Check size={13} strokeWidth={3} /> : n}
      </span>
      {!last && <span aria-hidden className={`my-1 w-0.5 flex-1 ${signed ? 'bg-olive-600' : 'bg-stone-200'}`} />}
    </div>
  )
}

const CHIP = 'inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium'

// One place for everything about a document's signatures: the requester signs
// their own line (or takes their signature back off), and picks who signs the
// other lines online — any line left without anyone is signed in pen on paper.
// Nothing happens until the one button at the bottom, which says what it will do.
export default function AssignSignersModal({ submission, settings, signers, currentUid, currentName, currentSignature, canSignAny, onClose, onDone }: Props) {
  const { refresh: refreshProfile } = useAuth()
  const allBlocks = formSignatureBlocks(settings)
  const ownBlock = allBlocks[0]
  const others = allBlocks.slice(1)
  const sigs = submission.signatures ?? []
  const sigFor = (id: string) => sigs.find(x => x.blockId === id)
  const ownSig = ownBlock ? sigFor(ownBlock.id) : undefined
  const ownSigned = ownSig?.status === 'signed'

  // The requester's line starts as it is: signed stays signed; unsigned starts
  // ticked when there is a signature to put on it — that is what most people
  // open this for.
  const [signMine, setSignMine] = useState(ownSigned || !!currentSignature)
  // The other lines start as they are when someone is waiting on them; a line
  // nobody has been asked for yet starts with whoever this person sent it to
  // last time (lastSigners) — still someone who can sign, and never the requester.
  const [assign, setAssign] = useState<Record<string, string>>(() => {
    const start: Record<string, string> = Object.fromEntries(sigs.filter(x => x.status === 'pending').map(x => [x.blockId, x.assignedUid]))
    for (const b of others) {
      if (sigFor(b.id)) continue
      const last = recallSigner(currentUid, submission.formType, b.id)
      if (last && last !== submission.createdBy && signers.some(s => s.uid === last)) start[b.id] = last
    }
    return start
  })
  const [busy, setBusy] = useState(false)
  const [rowBusy, setRowBusy] = useState<string | null>(null)

  // Done at once, on its own line: the rest of the modal is left as it was.
  async function signNow(blockId: string, blockLabel: string) {
    if (rowBusy || !(await uiConfirm('ลายเซ็นของคุณจะถูกแปะลงเอกสารทันที', {
      title: `เซ็นช่อง "${blockLabel}" ?`, confirmText: 'เซ็น',
    }))) return
    setRowBusy(blockId)
    try {
      await signBlockAsSelf(submission, { id: blockId, label: blockLabel }, { uid: currentUid, name: currentName })
      onDone(); onClose()
    } catch (e) {
      uiAlert(dbErrorMessage(e), { title: 'เซ็นไม่สำเร็จ' })
    } finally { setRowBusy(null) }
  }
  async function unsignNow(blockId: string, blockLabel: string, signedBy: string) {
    if (rowBusy || !(await uiConfirm(signedBy && signedBy !== currentName ? `ลายเซ็นของ ${signedBy} จะถูกลบออกจากช่องนี้` : 'ลายเซ็นของคุณจะถูกลบออกจากช่องนี้', {
      title: `ลบลายเซ็นช่อง "${blockLabel}" ?`, tone: 'danger', confirmText: 'ลบลายเซ็น',
    }))) return
    setRowBusy(blockId)
    try {
      await unsignDocument(submission.id, blockId)
      onDone(); onClose()
    } catch (e) {
      uiAlert(dbErrorMessage(e), { title: 'ลบลายเซ็นไม่สำเร็จ' })
    } finally { setRowBusy(null) }
  }
  const signerName = (uid: string) => signers.find(s => s.uid === uid)?.name ?? ''

  // What the button will do.
  const willSign = !!ownBlock && signMine && !ownSigned && !!currentSignature
  const willUnsign = !!ownBlock && !signMine && ownSigned
  const open = others.filter(b => sigFor(b.id)?.status !== 'signed')
  const newSends = open.filter(b => assign[b.id] && sigFor(b.id)?.assignedUid !== assign[b.id]).length
  const recalled = open.filter(b => sigFor(b.id)?.status === 'pending' && !assign[b.id]).length
  // A line waiting on the requester from before, now left unticked.
  const dropOwnPending = ownSig?.status === 'pending' && !signMine
  const changed = willSign || willUnsign || dropOwnPending || newSends > 0 || recalled > 0
  const action = willSign && newSends ? `เซ็นและส่งให้ ${newSends} คน`
    : willSign ? 'เซ็นเอกสาร'
    : newSends && !willUnsign && !recalled ? `ส่งให้ ${newSends} คนเซ็น`
    : willUnsign && !newSends && !recalled ? 'เอาลายเซ็นออก'
    : 'บันทึก'

  async function confirm() {
    if (!changed || busy) return
    setBusy(true)
    try {
      // Taking the signature off leaves the line waiting on the requester; the
      // assignment below, which no longer lists it, then clears it.
      if (willUnsign) await unsignDocument(submission.id, ownBlock.id)
      // Each line carries its place among the form's lines (seq): the lines
      // are signed in that order, one after another (data/signOrder).
      const seqOf = (id: string) => allBlocks.findIndex(x => x.id === id)
      const assignments: DocSignature[] = [
        ...(willSign || (ownSig?.status === 'pending' && signMine)
          ? [{ blockId: ownBlock.id, blockLabel: ownBlock.label, assignedUid: currentUid, assignedName: currentName, status: 'pending' as const, seq: seqOf(ownBlock.id) }]
          : []),
        ...open.filter(b => assign[b.id]).map(b => ({
          blockId: b.id, blockLabel: b.label, assignedUid: assign[b.id], assignedName: signerName(assign[b.id]), status: 'pending' as const, seq: seqOf(b.id),
        })),
      ]
      // Lines the form no longer lists are not in `allBlocks`, and assign_signers
      // keeps only already-signed entries — resend their pending assignments or
      // the people waiting on them are dropped without a word.
      const listed = new Set(allBlocks.map(b => b.id))
      const strays = sigs.filter(x => x.status === 'pending' && !listed.has(x.blockId))
      await assignSigners(submission.id, [...assignments, ...strays])
      // Next time these lines start with the same people (or paper) picked.
      rememberSigners(currentUid, submission.formType, Object.fromEntries(open.map(b => [b.id, assign[b.id] ?? ''])))
      if (willSign) await signDocument(submission.id, ownBlock.id)
      // Only the people newly asked: someone already waiting was told the first
      // time. notify-signers mails just the one whose turn it is; the rest are
      // mailed in turn, as each line before theirs is signed.
      const asked = open.filter(b => assign[b.id] && sigFor(b.id)?.assignedUid !== assign[b.id]).map(b => assign[b.id])
      const mail = notifySummary(await notifySigners(submission.id, asked))
      const first = open.find(b => assign[b.id])
      uiAlert(
        newSends && first
          ? `เรียบร้อย — ส่งให้ ${signerName(assign[first.id])} (${first.label}) เซ็นก่อน แล้วระบบส่งต่อตามลำดับเอง${mail ? `\n${mail}` : ''}`
          : willSign ? 'เซ็นเอกสารแล้ว' : 'บันทึกแล้ว',
        { tone: 'success' },
      )
      onDone(); onClose()
    } catch (e) {
      uiAlert(dbErrorMessage(e), { title: 'ทำรายการไม่สำเร็จ' })
    } finally { setBusy(false) }
  }

  // How the lines will go, in words, at the foot of the dialog.
  const toSend = open.filter(b => assign[b.id]).length
  const onPaper = open.length - toSend
  const summary = [toSend > 0 && `ส่งให้เซ็น ${toSend} คน`, onPaper > 0 && `เซ็นบนกระดาษ ${onPaper} ช่อง`].filter(Boolean).join(' · ')

  return (
    // Centred on the screen; a screen too short for it scrolls instead.
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/40">
      <div className="flex min-h-full items-center justify-center p-4 sm:p-8" onClick={onClose}>
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`เซ็น / ส่งเซ็น ${submission.docNumber}`}
          className="w-full max-w-2xl rounded-lg border border-stone-200 bg-white shadow-2xl"
          onClick={e => e.stopPropagation()}
        >
          <div className="flex items-center gap-3 border-b border-stone-100 px-6 py-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-clay-50 text-clay-600"><Signature size={20} /></div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-lg font-semibold text-stone-900">เซ็น / ส่งเซ็น</h2>
              <div className="truncate text-xs text-stone-500">
                <span className="tabular-nums">{submission.docNumber}</span>
                {(settings.name || settings.title) && <> · {settings.name || settings.title}</>}
              </div>
            </div>
            <button onClick={onClose} aria-label="ปิด" className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-600"><X size={18} /></button>
          </div>

          {/* One line-up, in signing order: the requester's own line first, then each
              line down to the last. The system sends it to one person at a time. */}
          <div className="px-6 py-5">
            <h3 className="mb-4 flex items-baseline justify-between gap-3 text-sm font-semibold text-stone-900">
              ลำดับการเซ็น
              <span className="text-xs font-normal text-stone-500">ส่งให้ทีละคนตามลำดับ</span>
            </h3>
            <ol>
              {ownBlock && (
                <li className="flex gap-3">
                  <Rail n={1} signed={ownSigned} last={others.length === 0} />
                  <div className={`min-w-0 flex-1 ${others.length > 0 ? 'pb-5' : ''}`}>
                    <div className="mb-1.5 flex min-h-6 items-center text-sm font-semibold text-stone-900">{ownBlock.label}</div>
                    <OwnSignatureToggle
                      signature={ownSigned ? (ownSig?.signatureImage ?? currentSignature) : currentSignature}
                      blockLabel={ownBlock.label}
                      on={signMine}
                      onChange={setSignMine}
                      fullWidth
                      upload={{ uid: currentUid, onUploaded: refreshProfile }}
                      texts={ownSigned ? {
                        on: 'เซ็นแล้ว',
                        onHint: formatDateTime(ownSig?.signedAt),
                        off: 'จะเอาลายเซ็นออก',
                        offHint: 'ลายเซ็นจะถูกลบออกจากช่องนี้',
                      } : {
                        on: 'ลงลายเซ็นของฉัน',
                        onHint: 'ใช้ลายเซ็นที่อัปโหลดไว้ในระบบ',
                        off: 'ไม่ใส่ลายเซ็นของฉัน',
                        offHint: 'เซ็นบนกระดาษแทน',
                      }}
                    />
                  </div>
                </li>
              )}
              {others.map((b, i) => {
                const sig = sigFor(b.id)
                const picked = assign[b.id] ?? ''
                const signed = sig?.status === 'signed'
                return (
                  <li key={b.id} className="flex gap-3">
                    <Rail n={(ownBlock ? 2 : 1) + i} signed={signed} last={i === others.length - 1} />
                    <div className={`min-w-0 flex-1 ${i < others.length - 1 ? 'pb-5' : ''}`}>
                      <div className="mb-1.5 flex min-h-6 items-center justify-between gap-3">
                        <span className="text-sm font-semibold text-stone-900">{b.label}</span>
                        {!signed && (
                          sig?.status === 'pending' && sig.assignedUid === picked ? (
                            <span className={`${CHIP} bg-ochre-50 text-ochre-700`}><Clock3 size={13} /> รอเซ็น</span>
                          ) : picked ? (
                            <span className={`${CHIP} bg-clay-50 text-clay-700`}><Send size={13} /> จะส่งให้เซ็น</span>
                          ) : (
                            <span className={`${CHIP} bg-stone-100 text-stone-600`}><PenLine size={13} /> เซ็นบนกระดาษ</span>
                          )
                        )}
                      </div>
                      {signed ? (
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className={`${CHIP} bg-olive-50 text-olive-700`}>
                            <CheckCircle2 size={14} /> เซ็นแล้วโดย {sig.assignedName} · {formatDateTime(sig.signedAt)}
                          </span>
                          {canRemoveSignature(sig, currentUid) && (
                            <button type="button" disabled={!!rowBusy} onClick={() => unsignNow(b.id, b.label, sig.assignedName)}
                              className={`${ROW_BTN} border-rose-200 bg-white text-brick-600 hover:bg-rose-50`}>
                              {rowBusy === b.id ? <Spinner size={14} /> : <Eraser size={14} />} ลบลายเซ็น
                            </button>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <div className="min-w-0 flex-1">
                            <SignerSelect
                              className={`${ui.inputSm} w-full`}
                              ariaLabel={`ผู้เซ็นช่อง ${b.label}`}
                              value={picked}
                              onChange={uid => setAssign({ ...assign, [b.id]: uid })}
                              // The requester never signs another line of their own document.
                              signers={signers.filter(s => s.uid !== submission.createdBy)}
                              emptyLabel="— ไม่ส่งใคร (เซ็นบนกระดาษ) —"
                            />
                          </div>
                          {/* An admin can sign any line on the spot, without sending it anywhere. */}
                          {/* Never on one's own document: the requester signs only their own line. */}
                          {canSignAny && currentSignature && submission.createdBy !== currentUid && (
                            <button type="button" disabled={!!rowBusy} onClick={() => signNow(b.id, b.label)}
                              className={`${ROW_BTN} border-clay-200 bg-white text-clay-700 hover:bg-clay-50`}>
                              {rowBusy === b.id ? <Spinner size={14} /> : <Signature size={14} />} เซ็นตรงนี้
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </li>
                )
              })}
            </ol>
          </div>

          <div className="flex items-center gap-3 rounded-b-lg border-t border-stone-100 bg-stone-50/60 px-6 py-4">
            <div className="min-w-0 flex-1 truncate text-xs text-stone-500">{summary}</div>
            <button onClick={onClose} className={ui.btnSecondary}>ยกเลิก</button>
            <button onClick={confirm} disabled={!changed || busy} className={`${ui.btnPrimary} disabled:opacity-50`}>
              {busy ? <><Spinner size={16} /> กำลังทำรายการ...</> : <>{willSign ? <Signature size={16} /> : <Send size={16} />} {action}</>}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
