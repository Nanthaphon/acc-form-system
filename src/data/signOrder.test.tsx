import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { currentTurn, inOrder, isMyTurn, signQueue } from './signOrder'
import SignQueue from '../components/SignQueue'
import type { DocSignature } from '../types/schema'

const line = (blockId: string, uid: string, status: DocSignature['status'], seq?: number): DocSignature =>
  ({ blockId, blockLabel: blockId, assignedUid: uid, assignedName: uid, status, ...(seq !== undefined ? { seq } : {}) })

describe('signing in order', () => {
  // The database keeps signed lines first, so the list's order is not the form's.
  const sigs = [line('requester', 'me', 'signed', 0), line('approver', 'vp', 'pending', 2), line('head', 'boss', 'pending', 1)]

  it('follows the form order (seq), not the order the lines are kept in', () => {
    expect(inOrder(sigs).map(s => s.blockId)).toEqual(['requester', 'head', 'approver'])
  })

  it('waits on the first line still pending — the head before the approver', () => {
    expect(currentTurn(sigs)?.blockId).toBe('head')
    expect(isMyTurn(sigs, 'boss')).toBe(true)
    expect(isMyTurn(sigs, 'vp')).toBe(false)     // the approver waits for the head
  })

  it('moves on once that line is signed', () => {
    const next = sigs.map(s => (s.blockId === 'head' ? { ...s, status: 'signed' as const } : s))
    expect(isMyTurn(next, 'vp')).toBe(true)
  })

  it('reads lines sent before they had a place: the requester first, then as listed', () => {
    const old = [line('head', 'boss', 'pending'), line('approver', 'vp', 'pending'), line('requester', 'me', 'pending')]
    expect(currentTurn(old)?.blockId).toBe('requester')
  })

  it('says where each line stands', () => {
    expect(signQueue(sigs).map(q => [q.line.blockId, q.state])).toEqual([['requester', 'signed'], ['head', 'now'], ['approver', 'queued']])
  })
})

describe('SignQueue', () => {
  it('shows the line-up with whose turn it is', () => {
    render(<SignQueue signatures={[line('requester', 'me', 'signed', 0), line('head', 'สมชาย', 'pending', 1), line('approver', 'วิภา', 'pending', 2)]} />)
    expect(screen.getByText('· กำลังรอ')).toBeInTheDocument()
    expect(screen.getByText('· รอคิว')).toBeInTheDocument()
    expect(screen.getByText('· สมชาย')).toBeInTheDocument()
  })

  it('shows who sent it back and why', () => {
    render(<SignQueue signatures={[line('requester', 'me', 'signed', 0)]} returned={{ at: 1, byUid: 'b', byName: 'บอส', blockLabel: 'หัวหน้าแผนก', reason: 'ยอดไม่ตรง' }} />)
    expect(screen.getByText(/ถูกส่งกลับโดย บอส \(หัวหน้าแผนก\).*ยอดไม่ตรง/)).toBeInTheDocument()
  })
})
