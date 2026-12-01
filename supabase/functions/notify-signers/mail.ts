// The parts of notify-signers that are plain logic — who gets a notice and
// what it says — kept free of Deno and network calls so the app's own test
// run (vitest) covers them. index.ts does the fetching and sending.

export interface SignatureLine {
  blockId: string
  blockLabel: string
  assignedUid: string
  assignedName: string
  status: 'pending' | 'signed'
  signedAt?: number
  seq?: number
}

export interface DocForMail {
  createdBy: string
  docNumber: string
  signatures?: SignatureLine[] | null
  totals?: { grandTotal?: number; netTotal?: number } | null
  returned?: { at: number; byUid: string; byName: string; blockLabel: string; reason: string } | null
}

// ── Signing in order (the app's data/signOrder, the database's sign_turn_ok) ──
// A line's place: its seq, or — sent before lines had one — the requester's
// line first and the rest as listed. The line waited on is the first still pending.
export function currentTurn(doc: DocForMail): SignatureLine | undefined {
  return (doc.signatures ?? [])
    .map((s, i) => ({ s, k: typeof s.seq === 'number' ? s.seq : s.blockId === 'requester' ? -1 : i + 1 }))
    .sort((a, b) => a.k - b.k)
    .map(x => x.s)
    .find(s => s.status === 'pending')
}

/**
 * The lines to tell someone about: still waiting, for one of the people the
 * requester has just sent it to, and not the requester's own line — they are
 * the one pressing the button. One notice per person, however many lines of
 * the document are theirs.
 */
export function linesToNotify(doc: DocForMail, uids: string[]): SignatureLine[] {
  // Signing goes in order: only the person whose turn it is hears now; the
  // others are told as each line before theirs is signed (nextToNotify).
  const now = currentTurn(doc)
  if (!now || !uids.includes(now.assignedUid) || now.assignedUid === doc.createdBy) return []
  return [now]
}

/** Who to tell once a line is signed: whoever's turn it now is — not the
 *  requester (they hear about the signature itself) and not the signer. */
export function nextToNotify(doc: DocForMail, signerUid: string): SignatureLine | null {
  const now = currentTurn(doc)
  return now && now.assignedUid !== doc.createdBy && now.assignedUid !== signerUid ? now : null
}

/** A return the caller made in the last moments — the reason to write to the requester. */
export function justReturned(doc: DocForMail, callerUid: string, now: number): NonNullable<DocForMail['returned']> | null {
  const r = doc.returned
  if (!r || r.byUid !== callerUid || callerUid === doc.createdBy) return null
  return now - r.at <= SIGNED_FRESH_MS && r.at <= now + SIGNED_FRESH_MS ? r : null
}

const escapeHtml = (v: string) =>
  v.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export const formatBaht = (n: number) =>
  n.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** What the document comes to, as the printed form shows it: net when there is one. */
export function docAmount(doc: DocForMail): number | null {
  const t = doc.totals
  const n = t?.netTotal ?? t?.grandTotal
  return typeof n === 'number' && Number.isFinite(n) ? n : null
}

/** The document's own page in the app — where a mail's button lands. */
export const docLink = (appUrl: string, submissionId: string) =>
  `${appUrl.replace(/\/+$/, '')}/submission/${encodeURIComponent(submissionId)}/preview`

export interface MailInput {
  recipientName: string
  requesterName: string
  docNumber: string
  formName: string
  blockLabel: string
  amount: number | null
  /** The app's address, e.g. https://acc-form-system.vercel.app */
  appUrl: string
  /** The document — the button opens it, ready to sign. */
  submissionId: string
}

export function buildMail(m: MailInput): { subject: string; html: string } {
  const link = docLink(m.appUrl, m.submissionId)
  const subject = `เอกสารรอเซ็น ${m.docNumber} จาก ${m.requesterName}`
  const row = (label: string, value: string) => `
        <tr>
          <td style="padding:6px 0;color:#64757D;width:120px;vertical-align:top">${label}</td>
          <td style="padding:6px 0;color:#162024;font-weight:600">${escapeHtml(value)}</td>
        </tr>`
  const html = `<!doctype html>
<html lang="th"><body style="margin:0;padding:24px;background:#F7F9FA;font-family:Tahoma,'Leelawadee UI',sans-serif;font-size:15px;line-height:1.6">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E1E8EB;border-radius:8px">
    <tr><td style="padding:28px 32px">
      <p style="margin:0 0 16px;color:#162024">เรียน คุณ${escapeHtml(m.recipientName)}</p>
      <p style="margin:0 0 20px;color:#374449">มีเอกสารรอให้คุณเซ็นในช่อง <b>${escapeHtml(m.blockLabel)}</b></p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #EFF3F5;border-bottom:1px solid #EFF3F5;margin-bottom:24px">${
        row('เลขที่เอกสาร', m.docNumber)}${
        m.formName ? row('แบบฟอร์ม', m.formName) : ''}${
        row('ผู้เบิก', m.requesterName)}${
        m.amount !== null ? row('จำนวนเงิน', `${formatBaht(m.amount)} บาท`) : ''}
      </table>
      <a href="${escapeHtml(link)}" style="display:inline-block;background:#1E4E8C;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">เปิดเอกสารเพื่อเซ็น</a>
      <p style="margin:24px 0 0;color:#64757D;font-size:13px">อีเมลนี้ส่งอัตโนมัติจากระบบ Acc Documents — ไม่ต้องตอบกลับ</p>
    </td></tr>
  </table>
</body></html>`
  return { subject, html }
}

/** The body of Microsoft Graph's POST /users/{sender}/sendMail. */
export function graphMessage(to: string, subject: string, html: string) {
  return {
    message: {
      subject,
      body: { contentType: 'HTML', content: html },
      toRecipients: [{ emailAddress: { address: to } }],
    },
    saveToSentItems: false,
  }
}

// ── Someone has signed: tell the requester ─────────────────────────────────

/** A signature is "just now" for this long, so a call cannot be repeated to mail the requester again and again. */
export const SIGNED_FRESH_MS = 2 * 60_000

/**
 * The line the caller has signed in the last moments — the reason to write to
 * the requester. Null when there is no such line, or when the caller is the
 * requester themself (they need no notice of their own signature).
 */
export function justSigned(doc: DocForMail, blockId: string, callerUid: string, now: number): SignatureLine | null {
  if (callerUid === doc.createdBy) return null
  const line = (doc.signatures ?? []).find(s => s.blockId === blockId)
  if (!line || line.status !== 'signed' || line.assignedUid !== callerUid) return null
  if (typeof line.signedAt !== 'number' || now - line.signedAt > SIGNED_FRESH_MS || line.signedAt > now + SIGNED_FRESH_MS) return null
  return line
}

/** Every line of the document signed. */
export const allSigned = (doc: DocForMail): boolean =>
  (doc.signatures ?? []).length > 0 && (doc.signatures ?? []).every(s => s.status === 'signed')

export interface SignedMailInput {
  recipientName: string
  signerName: string
  docNumber: string
  formName: string
  blockLabel: string
  amount: number | null
  /** Was this the last signature: the document is approved in full. */
  complete: boolean
  /** Whose turn it is now, e.g. "ผู้อนุมัติ (วิภา)". */
  next?: string
  appUrl: string
  submissionId: string
}

export function buildSignedMail(m: SignedMailInput): { subject: string; html: string } {
  const link = docLink(m.appUrl, m.submissionId)
  const subject = m.complete
    ? `เอกสาร ${m.docNumber} เซ็นครบแล้ว`
    : `${m.signerName} เซ็นเอกสาร ${m.docNumber} แล้ว`
  const headline = m.complete
    ? `เอกสารของคุณได้รับการเซ็นครบทุกช่องแล้ว (ช่องสุดท้าย <b>${escapeHtml(m.blockLabel)}</b> โดย ${escapeHtml(m.signerName)})`
    : `<b>${escapeHtml(m.signerName)}</b> เซ็นเอกสารของคุณแล้วในช่อง <b>${escapeHtml(m.blockLabel)}</b>`
  const row = (label: string, value: string) => `
        <tr>
          <td style="padding:6px 0;color:#64757D;width:120px;vertical-align:top">${label}</td>
          <td style="padding:6px 0;color:#162024;font-weight:600">${escapeHtml(value)}</td>
        </tr>`
  const html = `<!doctype html>
<html lang="th"><body style="margin:0;padding:24px;background:#F7F9FA;font-family:Tahoma,'Leelawadee UI',sans-serif;font-size:15px;line-height:1.6">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E1E8EB;border-radius:8px">
    <tr><td style="padding:28px 32px">
      <p style="margin:0 0 16px;color:#162024">เรียน คุณ${escapeHtml(m.recipientName)}</p>
      <p style="margin:0 0 20px;color:#374449">${headline}</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #EFF3F5;border-bottom:1px solid #EFF3F5;margin-bottom:24px">${
        row('เลขที่เอกสาร', m.docNumber)}${
        m.formName ? row('แบบฟอร์ม', m.formName) : ''}${
        m.amount !== null ? row('จำนวนเงิน', `${formatBaht(m.amount)} บาท`) : ''}${
        row('สถานะ', m.complete ? 'เซ็นครบแล้ว' : m.next ? `รอ ${m.next}` : 'รอลายเซ็นช่องอื่น')}
      </table>
      <a href="${escapeHtml(link)}" style="display:inline-block;background:#1E4E8C;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">เปิดเอกสาร</a>
      <p style="margin:24px 0 0;color:#64757D;font-size:13px">อีเมลนี้ส่งอัตโนมัติจากระบบ Acc Documents — ไม่ต้องตอบกลับ</p>
    </td></tr>
  </table>
</body></html>`
  return { subject, html }
}

/** For a one-off resend (BACKFILL_TOKEN): the signed line, however long ago, by whoever. */
export function signedLine(doc: DocForMail, blockId: string): SignatureLine | null {
  const line = (doc.signatures ?? []).find(s => s.blockId === blockId)
  return line && line.status === 'signed' && line.assignedUid !== doc.createdBy ? line : null
}

// ── Sent back: tell the requester, with the reason ─────────────────────────

export interface ReturnedMailInput {
  recipientName: string
  returnerName: string
  docNumber: string
  formName: string
  blockLabel: string
  reason: string
  appUrl: string
  submissionId: string
}

export function buildReturnedMail(m: ReturnedMailInput): { subject: string; html: string } {
  const link = docLink(m.appUrl, m.submissionId)
  const subject = `เอกสาร ${m.docNumber} ถูกส่งกลับให้แก้`
  const row = (label: string, value: string) => `
        <tr>
          <td style="padding:6px 0;color:#64757D;width:120px;vertical-align:top">${label}</td>
          <td style="padding:6px 0;color:#162024;font-weight:600">${escapeHtml(value)}</td>
        </tr>`
  const html = `<!doctype html>
<html lang="th"><body style="margin:0;padding:24px;background:#F7F9FA;font-family:Tahoma,'Leelawadee UI',sans-serif;font-size:15px;line-height:1.6">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #E1E8EB;border-radius:8px">
    <tr><td style="padding:28px 32px">
      <p style="margin:0 0 16px;color:#162024">เรียน คุณ${escapeHtml(m.recipientName)}</p>
      <p style="margin:0 0 20px;color:#374449"><b>${escapeHtml(m.returnerName)}</b> (${escapeHtml(m.blockLabel)}) ส่งเอกสารของคุณกลับให้แก้ไข</p>
      <table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-top:1px solid #EFF3F5;border-bottom:1px solid #EFF3F5;margin-bottom:24px">${
        row('เลขที่เอกสาร', m.docNumber)}${
        m.formName ? row('แบบฟอร์ม', m.formName) : ''}${
        row('เหตุผล', m.reason)}
      </table>
      <a href="${escapeHtml(link)}" style="display:inline-block;background:#1E4E8C;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 24px;border-radius:8px">เปิดเอกสาร</a>
      <p style="margin:24px 0 0;color:#64757D;font-size:13px">อีเมลนี้ส่งอัตโนมัติจากระบบ Acc Documents — ไม่ต้องตอบกลับ</p>
    </td></tr>
  </table>
</body></html>`
  return { subject, html }
}
