import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import StatusBadge from './StatusBadge'
import type { Submission } from '../types/schema'

vi.mock('../data/submissions', async importOriginal => ({
  ...(await importOriginal<typeof import('../data/submissions')>()),
  listSigners: vi.fn(() => Promise.resolve([{ uid: 'uid-nick', name: 'ธาริตา ทดสอบ', nickname: 'ต่าย' }])),
}))

function pendingSubmission(): Submission {
  return {
    id: 'sub-1',
    formType: 'expense-claim',
    docNumber: 'GAC-202609-0001',
    header: {
      subject: '',
      categories: [],
      companyId: 'globe',
      firstName: 'พนักงาน',
      lastName: 'พีซี',
      position: '',
      job: '',
    },
    items: [],
    totals: { columnTotals: {}, grandTotal: 0, amountInThaiText: '' },
    createdBy: 'uid-1',
    createdByEmployeeId: 'E001',
    createdAt: 0,
    updatedAt: 0,
    printCount: 0,
    lastPrintedAt: null,
    signatures: [
      {
        blockId: 'checker',
        blockLabel: 'ผู้ตรวจสอบ',
        assignedUid: 'uid-2',
        assignedName: 'พนักงาน พีซี',
        status: 'pending',
      },
      {
        blockId: 'head',
        blockLabel: 'หัวหน้าแผนก',
        assignedUid: 'uid-3',
        assignedName: 'หัวหน้า DX',
        status: 'signed',
      },
    ],
  }
}

const stepsOf = (c: HTMLElement) => [...c.querySelectorAll('[data-step]')].map(e => e.getAttribute('data-step'))

describe('StatusBadge — steps', () => {
  const line = (blockId: string, status: 'signed' | 'pending', uid: string) => ({ blockId, blockLabel: blockId, assignedUid: uid, assignedName: uid, status })

  it('lays the line-up out as steps: signed, the one waited on, the ones to come', () => {
    const sub = { ...pendingSubmission(), signatures: [line('requester', 'signed', 'uid-1'), line('head', 'pending', 'uid-2'), line('approver', 'pending', 'uid-3')] }
    const { container } = render(<StatusBadge sub={sub} />)
    expect(stepsOf(container)).toEqual(['signed', 'now', 'queued'])
  })

  it('is one signed step when only the requester signed', () => {
    const sub = { ...pendingSubmission(), signatures: [line('requester', 'signed', 'uid-1')] }
    const { container } = render(<StatusBadge sub={sub} />)
    expect(stepsOf(container)).toEqual(['signed'])
    expect(screen.getByText('ผู้เบิกเซ็นแล้ว')).toBeInTheDocument()
  })

  it('lists who signed, and when, on hover — also once everyone has', () => {
    const at = new Date(2026, 11, 18, 20, 2).getTime()
    const signed = (blockId: string, uid: string) => ({ ...line(blockId, 'signed', uid), assignedName: 'ชื่อ-' + uid, signedAt: at })
    const sub = { ...pendingSubmission(), signatures: [signed('requester', 'uid-1'), signed('head', 'uid-2')] }
    render(<StatusBadge sub={sub} />)
    fireEvent.mouseEnter(screen.getByText('เซ็นครบ'))
    expect(screen.getByText('ลำดับการเซ็น')).toBeInTheDocument()
    expect(screen.getByText('ชื่อ-uid-1')).toBeInTheDocument()
    expect(screen.getByText('ชื่อ-uid-2')).toBeInTheDocument()
    expect(screen.getByText('เซ็นแล้ว 2 คน')).toBeInTheDocument()
  })

  it('does so for a document only the requester signed, too', () => {
    const sub = { ...pendingSubmission(), signatures: [{ ...line('requester', 'signed', 'uid-1'), assignedName: 'ผู้เบิก ทดสอบ', signedAt: 1 }] }
    render(<StatusBadge sub={sub} />)
    fireEvent.mouseEnter(screen.getByText('ผู้เบิกเซ็นแล้ว'))
    expect(screen.getByText('ผู้เบิก ทดสอบ')).toBeInTheDocument()
  })

  it('shows the signer’s nickname after the name, since people know each other by it', async () => {
    const sub = { ...pendingSubmission(), createdBy: 'uid-nick', signatures: [{ ...line('requester', 'signed', 'uid-nick'), assignedName: 'ธาริตา ทดสอบ', signedAt: 1 }] }
    render(<StatusBadge sub={sub} />)
    fireEvent.mouseEnter(screen.getByText('ผู้เบิกเซ็นแล้ว'))
    expect(await screen.findByText('(ต่าย)')).toBeInTheDocument()
  })

  it('is one empty step while nobody has signed', () => {
    const sub = { ...pendingSubmission(), signatures: [] }
    const { container } = render(<StatusBadge sub={sub} />)
    expect(stepsOf(container)).toEqual(['draft'])
    expect(screen.getByText('บันทึกแล้ว')).toBeInTheDocument()
  })

  it('shows every step signed when all have, and the edit count beside the words', () => {
    const sub = { ...pendingSubmission(), signatures: [line('requester', 'signed', 'uid-1'), line('head', 'signed', 'uid-2')] }
    const { container } = render(<StatusBadge sub={sub} note="แก้ไข 1 ครั้ง" />)
    expect(stepsOf(container)).toEqual(['signed', 'signed'])
    expect(screen.getByText('เซ็นครบ')).toBeInTheDocument()
    expect(screen.getByText(/แก้ไข 1 ครั้ง/)).toBeInTheDocument()
  })

  it('ends on a returned step after a return, and a single cancelled step when cancelled', () => {
    const returned = { ...pendingSubmission(), signatures: [line('requester', 'signed', 'uid-1')], returned: { at: 1, byUid: 'uid-2', byName: 'หัวหน้า', blockLabel: 'หัวหน้าแผนก', reason: 'ยอดผิด' } }
    const a = render(<StatusBadge sub={returned} />)
    expect(stepsOf(a.container)).toEqual(['signed', 'returned'])
    a.unmount()
    const voided = { ...pendingSubmission(), voided: { at: 1, byUid: 'uid-1', byName: 'x', reason: 'ผิด' } }
    const b = render(<StatusBadge sub={voided} />)
    expect(stepsOf(b.container)).toEqual(['void'])
  })
})

describe('StatusBadge', () => {
  it('shows a readable pending-signature tooltip on hover', () => {
    render(<StatusBadge sub={pendingSubmission()} />)

    fireEvent.mouseEnter(screen.getByText('รอ ผู้ตรวจสอบ (พนักงาน พีซี)'))

    // The whole line-up in signing order: who signed, whose turn it is.
    expect(screen.getByText('ลำดับการเซ็น')).toBeInTheDocument()
    expect(screen.getByText('เหลือ 1 คน')).toBeInTheDocument()
    expect(screen.getByText('ผู้ตรวจสอบ')).toBeInTheDocument()
    expect(screen.getByText('กำลังรอ')).toBeInTheDocument()
    expect(screen.getByText('หัวหน้าแผนก')).toBeInTheDocument()
    expect(screen.getByText('เซ็นแล้ว')).toBeInTheDocument()
  })
})
