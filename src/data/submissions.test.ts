import { describe, expect, it } from 'vitest'
import type { Submission, SubmissionSummary, DocSignature } from '../types/schema'
import { canRequestSignatures, DEFAULT_SIGNATURE_BLOCKS } from '../types/schema'
import { subStatus, statusLabel, statusMeta, isUnsigned, assignmentsForSelfSign, canRemoveSignature, signedByOthers, isSigned, onlyOwnerSigns, hasUnsignedLine } from './submissions'

function sub(signatures?: DocSignature[]): Submission {
  return {
    id: 'sub-1', formType: 'expense-claim', docNumber: 'GAC-202609-0001',
    header: { subject: '', categories: [], companyId: 'globe', firstName: '', lastName: '', position: '', job: '' },
    items: [], totals: { columnTotals: {}, grandTotal: 0, amountInThaiText: '' },
    createdBy: 'uid-1', createdByEmployeeId: 'E001',
    createdAt: 0, updatedAt: 0, printCount: 0, lastPrintedAt: null, signatures,
  }
}
const sig = (status: 'pending' | 'signed'): DocSignature =>
  ({ blockId: 'head', blockLabel: 'หัวหน้าแผนก', assignedUid: 'uid-2', assignedName: 'หัวหน้า', status })

describe('subStatus', () => {
  it('is บันทึกแล้ว when nobody was asked to sign — sending is optional', () => {
    expect(subStatus(sub())).toBe('done')
    expect(subStatus(sub([]))).toBe('done')
    expect(statusMeta('done').label).toBe('บันทึกแล้ว')
  })

  it('says the requester signed, not เซ็นครบ, when they are the only one on it', () => {
    const own: DocSignature = { blockId: 'requester', blockLabel: 'ผู้จัดทำเอกสาร', assignedUid: 'uid-1', assignedName: 'ผู้เบิก', status: 'signed' }
    expect(statusLabel(sub([own]))).toBe('ผู้เบิกเซ็นแล้ว')
    expect(onlyOwnerSigns(sub([own]))).toBe(true)
    expect(statusLabel(sub([own, sig('signed')]))).toBe('เซ็นครบ')
    expect(onlyOwnerSigns(sub([own, sig('pending')]))).toBe(false)
    expect(onlyOwnerSigns(sub([]))).toBe(false)
  })

  // Signing goes in order: the label names the one it is waiting on now.
  it('names who it is waiting on while signatures are outstanding', () => {
    const s = sub([sig('signed'), sig('pending')])
    expect(subStatus(s)).toBe('pending')
    expect(statusLabel(s)).toBe('รอ หัวหน้าแผนก (หัวหน้า)')
  })

  it('is ถูกส่งกลับ once sent back, until it is sent again', () => {
    const back = { ...sub([sig('signed')]), returned: { at: 1, byUid: 'b', byName: 'บอส', blockLabel: 'ผู้อนุมัติ', reason: 'ยอดผิด' } }
    expect(subStatus(back)).toBe('returned')
    expect(statusLabel(back)).toBe('ถูกส่งกลับ')
    expect(subStatus({ ...back, signatures: [sig('signed'), sig('pending')] })).toBe('pending')
  })

  it('is เซ็นครบ once every assigned block is signed', () => {
    expect(subStatus(sub([sig('signed')]))).toBe('signed')
  })
})

describe('hasUnsignedLine', () => {
  const blocks = [{ id: 'requester', label: 'ผู้จัดทำเอกสาร' }, { id: 'head', label: 'หัวหน้าแผนก' }]
  const own: DocSignature = { blockId: 'requester', blockLabel: 'ผู้จัดทำเอกสาร', assignedUid: 'uid-1', assignedName: 'ผู้เบิก', status: 'signed' }

  it('still has the head\'s line to send after the requester signed as they saved', () => {
    expect(subStatus(sub([own]))).toBe('signed')
    expect(hasUnsignedLine(sub([own]), blocks)).toBe(true)
  })

  it('counts a line someone was asked to sign as not yet signed, and is done once every line is', () => {
    expect(hasUnsignedLine(sub([own, sig('pending')]), blocks)).toBe(true)
    expect(hasUnsignedLine(sub([own, sig('signed')]), blocks)).toBe(false)
  })
})

describe('isUnsigned', () => {
  it('is true until anyone is assigned', () => {
    expect(isUnsigned(sub())).toBe(true)
    expect(isUnsigned(sub([]))).toBe(true)
    expect(isUnsigned(sub([sig('pending')]))).toBe(false)
    expect(isUnsigned(sub([sig('signed')]))).toBe(false)
  })
})

describe('canRequestSignatures', () => {
  it('needs a block besides the requester (the first block)', () => {
    expect(canRequestSignatures({ signatureBlocks: [{ id: 'requester', label: 'ผู้เบิก' }] })).toBe(false)
    expect(canRequestSignatures({ signatureBlocks: [{ id: 'requester', label: 'ผู้เบิก' }, { id: 'head', label: 'หัวหน้า' }] })).toBe(true)
  })

  it('uses the built-in blocks for a form that was never configured', () => {
    // form_settings.signatureBlocks defaults to [] in the DB.
    expect(canRequestSignatures({ signatureBlocks: [] })).toBe(DEFAULT_SIGNATURE_BLOCKS.length > 1)
    expect(canRequestSignatures(null)).toBe(true)
  })
})

describe('assignmentsForSelfSign', () => {
  const me = { uid: 'uid-1', name: 'ผู้ดูแล ระบบ' }
  const block = { id: 'requester', label: 'ผู้จัดทำเอกสาร' }
  const other = (blockId: string, status: 'pending' | 'signed'): DocSignature =>
    ({ blockId, blockLabel: blockId, assignedUid: 'uid-9', assignedName: 'คนอื่น', status })

  it('assigns the block to me, pending, so sign_document can stamp it', () => {
    expect(assignmentsForSelfSign([], block, me)).toEqual([
      { blockId: 'requester', blockLabel: 'ผู้จัดทำเอกสาร', assignedUid: 'uid-1', assignedName: 'ผู้ดูแล ระบบ', status: 'pending' },
    ])
    expect(assignmentsForSelfSign(undefined, block, me)).toHaveLength(1)
  })

  it('carries other people\u2019s pending assignments along — assign_signers replaces the whole pending set', () => {
    const out = assignmentsForSelfSign([other('checker', 'pending')], block, me)
    expect(out.map(x => x.blockId)).toEqual(['checker', 'requester'])
    expect(out.find(x => x.blockId === 'checker')?.assignedUid).toBe('uid-9')
  })

  it('does not resend blocks that are already signed (the database keeps those)', () => {
    const out = assignmentsForSelfSign([other('checker', 'signed')], block, me)
    expect(out.map(x => x.blockId)).toEqual(['requester'])
  })

  it('takes over the block when it was pending on me, without duplicating it', () => {
    const mineAlready: DocSignature =
      { blockId: 'requester', blockLabel: 'ผู้จัดทำเอกสาร', assignedUid: 'uid-1', assignedName: 'ผู้ดูแล ระบบ', status: 'pending' }
    const out = assignmentsForSelfSign([mineAlready], block, me)
    expect(out).toHaveLength(1)
    expect(out[0].assignedUid).toBe('uid-1')
  })

  it('never lets the same block appear twice', () => {
    const out = assignmentsForSelfSign(
      [other('requester', 'pending'), other('checker', 'pending')], block, me)
    const ids = out.map(x => x.blockId)
    expect(new Set(ids).size).toBe(ids.length)
    expect(out.find(x => x.blockId === 'requester')?.assignedUid).toBe('uid-1')
  })
})

describe('canRemoveSignature — a signature is taken back only by the one who signed', () => {
  const ME = 'uid-1', OTHER = 'uid-9'
  const s = (status: 'pending' | 'signed', assignedUid: string): DocSignature =>
    ({ blockId: 'b', blockLabel: 'b', assignedUid, assignedName: 'x', status })

  it('lets me take back a signature I put on', () => {
    expect(canRemoveSignature(s('signed', ME), ME)).toBe(true)
  })
  it('never lets the document owner clear the approver signature', () => {
    expect(canRemoveSignature(s('signed', OTHER), ME)).toBe(false)
  })
  it('refuses when the line was never signed — there is nothing to take back', () => {
    expect(canRemoveSignature(s('pending', ME), ME)).toBe(false)
  })
})

describe('signedByOthers', () => {
  const sig = (assignedUid: string, status: 'pending' | 'signed' = 'signed'): DocSignature =>
    ({ blockId: assignedUid, blockLabel: 'b', assignedUid, assignedName: 'x', status })
  it('is false while only the requester has signed, or others are still waiting', () => {
    expect(signedByOthers({ createdBy: 'me', signatures: [sig('me'), sig('boss', 'pending')] })).toBe(false)
    expect(signedByOthers({ createdBy: 'me', signatures: [] })).toBe(false)
  })
  it('is true once anyone else has signed', () => {
    expect(signedByOthers({ createdBy: 'me', signatures: [sig('me'), sig('boss')] })).toBe(true)
  })
})

describe('isSigned', () => {
  it('is false until someone actually signs — being asked to is not enough', () => {
    expect(isSigned(sub())).toBe(false)
    expect(isSigned(sub([]))).toBe(false)
    expect(isSigned(sub([sig('pending')]))).toBe(false)
  })
  it('is true from the first signature on, even with others still waiting', () => {
    expect(isSigned(sub([sig('signed')]))).toBe(true)
    expect(isSigned(sub([sig('pending'), sig('signed')]))).toBe(true)
  })
})

describe('a cancelled document', () => {
  const voided = { at: 1, byUid: 'uid-1', byName: 'ผู้เบิก', reason: 'กรอกยอดผิด' }
  it('is ยกเลิก whatever its signatures say', () => {
    const s = { ...sub([sig('signed')]), voided }
    expect(subStatus(s)).toBe('void')
    expect(statusLabel(s)).toBe('ยกเลิก')
  })
})

describe('displayStatus — one status everywhere', () => {
  it('counts a document only its requester signed with บันทึกแล้ว, not เซ็นครบ', async () => {
    const { displayStatus } = await import('./submissions')
    const own: DocSignature = { blockId: 'requester', blockLabel: 'ผู้เบิก', assignedUid: 'uid-1', assignedName: 'ผู้เบิก', status: 'signed' }
    expect(subStatus(sub([own]))).toBe('signed')        // the raw state the rules use
    expect(displayStatus(sub([own]))).toBe('done')      // what is shown, counted and filtered
    expect(displayStatus(sub([own, sig('signed')]))).toBe('signed')
    expect(displayStatus(sub([own, sig('pending')]))).toBe('pending')
  })
})

describe('amountOf — the total beside the filter count', () => {
  it('adds up what is shown, leaving out cancelled documents', async () => {
    const { amountOf } = await import('./submissions')
    const doc = (net: number, voided = false) =>
      ({ id: String(net), totals: { netTotal: net }, voided: voided ? { at: 1 } : null }) as unknown as SubmissionSummary
    expect(amountOf([doc(100), doc(250), doc(999, true)])).toBe(350)
    expect(amountOf([])).toBe(0)
  })
})
