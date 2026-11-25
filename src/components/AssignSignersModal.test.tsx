import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import AssignSignersModal from './AssignSignersModal'
import { assignSigners, signBlockAsSelf, signDocument, unsignDocument } from '../data/submissions'
import { notifySigners } from '../data/notify'
import { uiAlert } from './dialog/dialogService'
import type { DocSignature, FormSettings, SubmissionSummary } from '../types/schema'

vi.mock('../data/submissions', () => ({
  assignSigners: vi.fn(() => Promise.resolve()),
  signDocument: vi.fn(() => Promise.resolve()),
  unsignDocument: vi.fn(() => Promise.resolve()),
  signBlockAsSelf: vi.fn(() => Promise.resolve()),
  canRemoveSignature: (sig: { status: string; assignedUid: string }, me: string) => sig.status === 'signed' && sig.assignedUid === me,
}))
vi.mock('./dialog/dialogService', () => ({ uiAlert: vi.fn(), uiConfirm: vi.fn(() => Promise.resolve(true)) }))
vi.mock('../data/notify', async importOriginal => ({
  ...(await importOriginal<typeof import('../data/notify')>()),
  notifySigners: vi.fn(() => Promise.resolve({ sent: 1, noEmail: [], failed: [] })),
}))

const settings = { name: 'ใบรับเงินคืน', signatureBlocks: [{ id: 'maker', label: 'ผู้จัดทำเอกสาร' }, { id: 'checker', label: 'ผู้ตรวจสอบ' }] } as FormSettings
const signers = [{ uid: 'boss', name: 'ไกรธัช จิระกรธนัน' }, { uid: 'u1', name: 'นันทพล นายาต' }]
const mine = (status: 'signed' | 'pending'): DocSignature =>
  ({ blockId: 'maker', blockLabel: 'ผู้จัดทำเอกสาร', assignedUid: 'u1', assignedName: 'นันทพล นายาต', status, ...(status === 'signed' ? { signedAt: 1 } : {}) })

const show = (signatures: DocSignature[] = [], signature: string | null = 'data:image/png;base64,AA', canSignAny = false) => render(
  <MemoryRouter>
    <AssignSignersModal
      submission={{ id: 's1', docNumber: 'GAC-0011', createdBy: 'u1', signatures } as unknown as SubmissionSummary}
      settings={settings} signers={signers} currentUid="u1" currentName="นันทพล นายาต" currentSignature={signature} canSignAny={canSignAny}
      onClose={() => {}} onDone={() => {}}
    />
  </MemoryRouter>,
)
const pickHead = () => {
  fireEvent.focus(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' }))
  fireEvent.click(screen.getByRole('button', { name: 'ไกรธัช จิระกรธนัน' }))
}

beforeEach(() => { vi.clearAllMocks(); localStorage.clear() })

describe('เซ็น / ส่งเซ็น', () => {
  it('emails only the person newly asked, after the sending, and says so', async () => {
    show()
    pickHead()
    fireEvent.click(screen.getByRole('button', { name: /เซ็นและส่งให้ 1 คน/ }))
    await waitFor(() => expect(notifySigners).toHaveBeenCalledWith('s1', ['boss']))
    expect(vi.mocked(assignSigners).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(notifySigners).mock.invocationCallOrder[0])
    await waitFor(() => expect(uiAlert).toHaveBeenCalledWith(expect.stringContaining('แจ้งทางอีเมลแล้ว 1 คน'), expect.anything()))
  })

  it('does not email again someone who was already waiting', async () => {
    show([{ blockId: 'checker', blockLabel: 'ผู้ตรวจสอบ', assignedUid: 'boss', assignedName: 'ไกรธัช จิระกรธนัน', status: 'pending' }])
    fireEvent.click(screen.getByRole('button', { name: /เซ็นเอกสาร/ }))
    await waitFor(() => expect(signDocument).toHaveBeenCalled())
    expect(notifySigners).toHaveBeenCalledWith('s1', [])
  })

  it('signs my line and sends the head\'s in one go, saying so on the button', async () => {
    show()
    expect(screen.getByRole('checkbox', { name: /ใส่ลายเซ็นของฉัน/ })).toBeChecked()
    expect(screen.getByRole('button', { name: /เซ็นเอกสาร/ })).toBeEnabled()
    pickHead()
    fireEvent.click(screen.getByRole('button', { name: /เซ็นและส่งให้ 1 คน/ }))
    await waitFor(() => expect(signDocument).toHaveBeenCalledWith('s1', 'maker'))
    expect(vi.mocked(assignSigners).mock.calls[0][1].map(a => [a.blockId, a.assignedUid])).toEqual([['maker', 'u1'], ['checker', 'boss']])
    expect(vi.mocked(assignSigners).mock.invocationCallOrder[0]).toBeLessThan(vi.mocked(signDocument).mock.invocationCallOrder[0])
  })

  it('signs my line afterwards, on a document saved without it', async () => {
    show()
    fireEvent.click(screen.getByRole('button', { name: /เซ็นเอกสาร/ }))
    await waitFor(() => expect(signDocument).toHaveBeenCalledWith('s1', 'maker'))
  })

  it('sends only, leaving my line for pen, when switched off', async () => {
    show()
    fireEvent.click(screen.getByRole('checkbox', { name: /ใส่ลายเซ็นของฉัน/ }))
    pickHead()
    fireEvent.click(screen.getByRole('button', { name: /ส่งให้ 1 คนเซ็น/ }))
    await waitFor(() => expect(assignSigners).toHaveBeenCalled())
    expect(vi.mocked(assignSigners).mock.calls[0][1].map(a => a.blockId)).toEqual(['checker'])
    expect(signDocument).not.toHaveBeenCalled()
  })

  it('shows my signature as signed, and takes it off when switched off', async () => {
    show([mine('signed')])
    expect(screen.getByText('เซ็นแล้ว')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /บันทึก/ })).toBeDisabled()
    fireEvent.click(screen.getByRole('checkbox', { name: /ใส่ลายเซ็นของฉัน/ }))
    fireEvent.click(screen.getByRole('button', { name: /เอาลายเซ็นออก/ }))
    await waitFor(() => expect(unsignDocument).toHaveBeenCalledWith('s1', 'maker'))
    expect(vi.mocked(assignSigners).mock.calls[0][1]).toEqual([])
  })

  it('starts the first time with nobody — for pen — and next time with whoever was picked last', async () => {
    const first = show([mine('signed')])
    expect(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toHaveValue('')
    expect(screen.getByText('เซ็นบนกระดาษ')).toBeInTheDocument()
    pickHead()
    expect(screen.getByText('จะส่งให้เซ็น')).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /ส่งให้ 1 คนเซ็น/ }))
    await waitFor(() => expect(assignSigners).toHaveBeenCalled())
    first.unmount()
    // The next document: the same person, already picked — no search again.
    show()
    expect(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toHaveValue('ไกรธัช จิระกรธนัน')
  })

  it('never starts a line with someone who has signed it, or is waiting on it', () => {
    localStorage.setItem('lastSigners:u1', JSON.stringify({ '*:checker': 'boss' }))
    show([mine('signed'), { blockId: 'checker', blockLabel: 'ผู้ตรวจสอบ', assignedUid: 'boss', assignedName: 'ไกรธัช จิระกรธนัน', status: 'signed', signedAt: 1 }])
    expect(screen.queryByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toBeNull()
  })

  it('never starts a line with the requester, nor with someone no longer on the list', () => {
    localStorage.setItem('lastSigners:u1', JSON.stringify({ '*:checker': 'u1' }))
    const a = show()
    expect(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toHaveValue('')
    a.unmount()
    localStorage.setItem('lastSigners:u1', JSON.stringify({ '*:checker': 'gone' }))
    show()
    expect(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toHaveValue('')
  })

  it('keeps a line already waiting on someone as it is', () => {
    show([mine('signed'), { blockId: 'checker', blockLabel: 'ผู้ตรวจสอบ', assignedUid: 'boss', assignedName: 'ไกรธัช จิระกรธนัน', status: 'pending' }])
    expect(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' })).toHaveValue('ไกรธัช จิระกรธนัน')
    expect(screen.getByText('รอเซ็น')).toBeInTheDocument()
  })

  it('offers to upload a signature when there is none, and can still send', async () => {
    show([], null)
    expect(screen.getByLabelText('เลือกไฟล์ลายเซ็น')).toHaveAttribute('type', 'file')
    pickHead()
    fireEvent.click(screen.getByRole('button', { name: /ส่งให้ 1 คนเซ็น/ }))
    await waitFor(() => expect(assignSigners).toHaveBeenCalled())
    expect(signDocument).not.toHaveBeenCalled()
  })
})

describe('เซ็น / ส่งเซ็น — signing or clearing one line at once', () => {
  const checkerSigned: DocSignature = { blockId: 'checker', blockLabel: 'ผู้ตรวจสอบ', assignedUid: 'boss', assignedName: 'ไกรธัช จิระกรธนัน', status: 'signed', signedAt: 1 }

  // The requester signs only their own line: approving one's own claim is no approval.
  it('never offers the requester เซ็นตรงนี้ on another line of their own document', () => {
    show([], 'data:image/png;base64,AA', true)
    expect(screen.queryByRole('button', { name: /เซ็นตรงนี้/ })).toBeNull()
    expect(signBlockAsSelf).not.toHaveBeenCalled()
  })

  it('leaves the requester out of the people who can sign the other lines', () => {
    show()
    fireEvent.focus(screen.getByRole('textbox', { name: 'ผู้เซ็นช่อง ผู้ตรวจสอบ' }))
    expect(screen.getByRole('button', { name: 'ไกรธัช จิระกรธนัน' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'นันทพล นายาต' })).toBeNull()
  })

  it('offers no เซ็นตรงนี้ to someone who is not an admin', () => {
    show()
    expect(screen.queryByRole('button', { name: /เซ็นตรงนี้/ })).toBeNull()
  })

  // A signature is taken back only by the one who signed — the requester who
  // needs an approved document changed makes a new round (R1) instead.
  it('never lets the requester take the approver signature off their document', () => {
    show([checkerSigned])
    expect(screen.getByText(/เซ็นแล้วโดย ไกรธัช จิระกรธนัน/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ลบลายเซ็น/ })).toBeNull()
    expect(unsignDocument).not.toHaveBeenCalled()
  })
})
