import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import PrintHistoryPage from './PrintHistoryPage'
import { deleteSubmission, listAllSubmissions, setDocStatus } from '../../data/submissions'
import { uiConfirm } from '../../components/dialog/dialogService'
import type { DocSignature, SubmissionSummary } from '../../types/schema'
import { setNavAction } from '../../shared/navAction'

const doc = (id: string, docNumber: string, more: Partial<SubmissionSummary> = {}): SubmissionSummary => ({
  id, docNumber, formType: 'expense', createdBy: 'u1', createdByEmployeeId: '1010154',
  header: { subject: '', categories: [], companyId: '', firstName: '', lastName: '', position: '', job: '' },
  totals: { columnTotals: {}, grandTotal: 100, amountInThaiText: '' },
  createdAt: 1, updatedAt: 1, printCount: 0, lastPrintedAt: null, ...more,
} as SubmissionSummary)

const bossSigned: DocSignature = { blockId: 'checker', blockLabel: 'ผู้ตรวจสอบ', assignedUid: 'boss', assignedName: 'หัวหน้า', status: 'signed' }
// 0048 was signed, found wrong, and corrected: the correction carries its
// number plus the round (…-R1).
const rows = [
  doc('b', 'GAC-0048-R1', { replaces: { id: 'a', docNumber: 'GAC-0048' } }),
  doc('a', 'GAC-0048', { signatures: [bossSigned], voided: { at: 1, byUid: 'u1', byName: 'ธนัตถ์', reason: 'กรอกยอดผิด', replacedById: 'b', replacedByNumber: 'GAC-0048-R1' } }),
  doc('c', 'GAC-0049', { signatures: [bossSigned] }),
  doc('d', 'GAC-0050'),
]

vi.mock('../../data/submissions', async importOriginal => ({
  ...await importOriginal<object>(),
  listAllSubmissions: vi.fn(() => Promise.resolve(rows)),
  voidingAvailable: vi.fn(() => true),
  docStatusAvailable: vi.fn(() => true),
  setDocStatus: vi.fn(() => Promise.resolve()),
  deleteSubmission: vi.fn(() => Promise.resolve()),
}))
vi.mock('../../data/versions', async importOriginal => ({
  ...await importOriginal<object>(),
  getVersionCounts: vi.fn(() => Promise.resolve({})),
}))
vi.mock('../../data/users', () => ({ listEmployees: vi.fn(() => Promise.resolve([])) }))
vi.mock('../../data/formSettings', () => ({ listForms: vi.fn(() => Promise.resolve([{ formType: 'expense', name: 'ใบเบิก' }])) }))
vi.mock('../../data/formGroups', () => ({ listGroups: vi.fn(() => Promise.resolve([])) }))
vi.mock('../../data/fieldOptions', async importOriginal => ({
  ...await importOriginal<object>(),
  loadOptionLists: vi.fn(() => Promise.resolve({ department: [], position: [], docStatus: ['เอกสารผิด', 'ไม่ได้ใช้'] })),
}))
vi.mock('../../components/dialog/dialogService', () => ({ uiAlert: vi.fn(), uiConfirm: vi.fn(), uiPrompt: vi.fn() }))

const show = () => render(<MemoryRouter><PrintHistoryPage /></MemoryRouter>)
const rowOf = async (docNumber: string) => (await screen.findByText(docNumber)).closest('tr') as HTMLElement

beforeEach(() => { vi.mocked(setDocStatus).mockClear(); setNavAction('POP') })

describe('ประวัติทั้งหมด — เอกสารที่แก้ไขแล้ว', () => {
  it('แสดงฉบับล่าสุดบรรทัดเดียว พับฉบับก่อนหน้าไว้ข้างใน', async () => {
    show()
    expect(await screen.findByText('GAC-0048-R1')).toBeInTheDocument()
    expect(screen.queryByText('GAC-0048')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /ดูฉบับก่อนหน้า 1 ฉบับ/ }))
    const old = await rowOf('GAC-0048')
    expect(within(old).getByText(/กรอกยอดผิด/)).toBeInTheDocument()
    expect(within(old).getByRole('link', { name: /ดูเอกสารฉบับ GAC-0048/ })).toHaveAttribute('href', '/submission/a/preview')
  })

  it('เอกสารที่เซ็นครบแล้วยังแก้ได้ โดยออกเป็นฉบับแก้ไข', async () => {
    show()
    const signed = await rowOf('GAC-0049')
    expect(within(signed).getByRole('link', { name: /ฉบับแก้ไข/ })).toHaveAttribute('href', '/form/expense?revise=c')
  })

  it('เอกสารที่ยังไม่มีลายเซ็น แก้ในเอกสารเดิมเหมือนเดิม', async () => {
    show()
    const plain = await rowOf('GAC-0050')
    expect(within(plain).getByRole('link', { name: 'แก้ไขเอกสาร' })).toHaveAttribute('href', '/submission/d')
  })

  it('คัดลอก / ยกเลิก / ลบ อยู่ในเมนู ⋯ ส่วนแก้ไขกับพิมพ์อยู่บนแถว', async () => {
    show()
    const plain = await rowOf('GAC-0050')
    expect(within(plain).queryByRole('button', { name: /ลบเอกสาร/ })).toBeNull()
    fireEvent.click(within(plain).getByRole('button', { name: 'ตัวเลือกเพิ่มเติม' }))
    expect(screen.getByRole('menuitem', { name: 'คัดลอกเป็นเอกสารใหม่' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: 'ยกเลิกเอกสาร' })).toBeInTheDocument()
    expect(screen.getByRole('menuitem', { name: /ลบเอกสาร/ })).toBeInTheDocument()
  })

  it('ปุ่มการจัดการเหลือแต่ไอคอน แต่ยังบอกได้ว่าปุ่มไหนคืออะไร', async () => {
    show()
    const plain = await rowOf('GAC-0050')
    const print = within(plain).getByRole('link', { name: 'ดูเอกสาร / สั่งพิมพ์' })
    expect(print).toHaveTextContent('')
  })
})

// The admin's tag on a document is gone: a document is cancelled with ยกเลิกเอกสาร.
describe('ประวัติทั้งหมด — ไม่มีป้ายสถานะ', () => {
  it('ไม่มีคอลัมน์ป้ายสถานะ และไม่มีตัวกรองป้าย', async () => {
    localStorage.clear()
    show()
    expect(await screen.findByText('GAC-0050')).toBeInTheDocument()
    expect(screen.queryByRole('columnheader', { name: 'ป้ายสถานะ' })).toBeNull()
    expect(screen.queryByRole('combobox', { name: /ป้ายสถานะ|สถานะเอกสาร/ })).toBeNull()
  })
})

describe('ประวัติทั้งหมด — แบ่งหน้า', () => {
  const many = (n: number) => Array.from({ length: n }, (_, i) => doc(`m${i + 1}`, `GAC-${String(i + 1).padStart(4, '0')}`))
  let data: SubmissionSummary[] = []
  const lines = () => screen.getAllByText(/^GAC-\d{4}$/).map(e => e.textContent)
  const pager = () => screen.getByRole('navigation', { name: 'เลือกหน้า' })
  const go = (name: string) => fireEvent.click(within(pager()).getByRole('button', { name }))
  const deleteRow = async (docNumber: string) => {
    const row = (await screen.findByText(docNumber)).closest('tr') as HTMLElement
    fireEvent.click(within(row).getByRole('button', { name: 'ตัวเลือกเพิ่มเติม' }))
    fireEvent.click(screen.getByRole('menuitem', { name: /ลบเอกสาร/ }))
    await waitFor(() => expect(screen.queryByText(docNumber)).toBeNull())
  }

  beforeEach(() => {
    localStorage.clear()
    data = many(25)
    vi.mocked(listAllSubmissions).mockImplementation(() => Promise.resolve(data))
    vi.mocked(deleteSubmission).mockImplementation(async id => { data = data.filter(r => r.id !== id) })
    vi.mocked(uiConfirm).mockResolvedValue(true)
  })
  afterEach(() => { vi.mocked(listAllSubmissions).mockImplementation(() => Promise.resolve(rows)) })

  it('แสดงหน้าละ 10 รายการ พร้อมบอกช่วงที่แสดงจากทั้งหมด', async () => {
    show()
    await screen.findByText('GAC-0001')
    expect(lines()).toHaveLength(10)
    expect(pager()).toHaveTextContent('1–10 จาก 25')
    expect(within(pager()).getByRole('combobox', { name: 'แสดงต่อหน้า' })).toHaveValue('10')
    expect(within(pager()).getByRole('button', { name: 'หน้าแรก' })).toBeDisabled()
    expect(within(pager()).getByRole('button', { name: 'หน้าก่อนหน้า' })).toBeDisabled()
  })

  it('กด ถัดไป / หน้าสุดท้าย / ก่อนหน้า / หน้าแรก', async () => {
    show()
    await screen.findByText('GAC-0001')
    go('หน้าถัดไป')
    expect(lines()[0]).toBe('GAC-0011')
    go('หน้าสุดท้าย')
    expect(lines()).toEqual(['GAC-0021', 'GAC-0022', 'GAC-0023', 'GAC-0024', 'GAC-0025'])
    expect(pager()).toHaveTextContent('21–25 จาก 25')
    expect(within(pager()).getByRole('button', { name: 'หน้าถัดไป' })).toBeDisabled()
    go('หน้าก่อนหน้า')
    expect(lines()[0]).toBe('GAC-0011')
    go('หน้าแรก')
    expect(lines()[0]).toBe('GAC-0001')
  })

  it('เลือกจำนวนต่อหน้าได้ และจำไว้ครั้งหน้า', async () => {
    const { unmount } = show()
    await screen.findByText('GAC-0001')
    go('หน้าถัดไป')
    fireEvent.change(within(pager()).getByRole('combobox', { name: 'แสดงต่อหน้า' }), { target: { value: '25' } })
    expect(lines()).toHaveLength(25)
    expect(pager()).toHaveTextContent('1–25 จาก 25')
    unmount()
    show()
    await screen.findByText('GAC-0001')
    expect(lines()).toHaveLength(25)
  })

  it('ค้นหาแล้วกลับไปหน้าแรก', async () => {
    show()
    await screen.findByText('GAC-0001')
    go('หน้าถัดไป')
    fireEvent.change(screen.getByPlaceholderText(/ค้นหา/), { target: { value: 'GAC-00' } })
    expect(lines()[0]).toBe('GAC-0001')
  })

  it('ลบเอกสารแล้วยังอยู่หน้าเดิม', async () => {
    show()
    await screen.findByText('GAC-0001')
    go('หน้าถัดไป')
    await deleteRow('GAC-0012')
    expect(lines()[0]).toBe('GAC-0011')
    expect(pager()).toHaveTextContent('11–20 จาก 24')
  })

  it('ลบรายการสุดท้ายของหน้าสุดท้าย แล้วถอยไปหน้าก่อน', async () => {
    data = many(21)
    show()
    await screen.findByText('GAC-0001')
    go('หน้าสุดท้าย')
    await deleteRow('GAC-0021')
    expect(lines()[0]).toBe('GAC-0011')
    expect(pager()).toHaveTextContent('11–20 จาก 20')
  })

  it('ไม่ถึง 10 รายการ ไม่มีแถบแบ่งหน้า', async () => {
    data = many(4)
    show()
    await screen.findByText('GAC-0001')
    expect(screen.queryByRole('navigation', { name: 'เลือกหน้า' })).toBeNull()
  })
})

describe('ประวัติทั้งหมด — คอลัมน์เริ่มต้น', () => {
  it('ไม่แสดง “พิมพ์ล่าสุด” จนกว่าจะเลือกเปิดเอง', async () => {
    localStorage.clear()
    show()
    await screen.findByRole('columnheader', { name: 'เอกสาร' })
    expect(screen.queryByRole('columnheader', { name: 'พิมพ์ล่าสุด' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /คอลัมน์/ }))
    fireEvent.click(screen.getByRole('menuitemcheckbox', { name: /พิมพ์ล่าสุด/ }))
    expect(screen.getByRole('columnheader', { name: 'พิมพ์ล่าสุด' })).toBeInTheDocument()
  })
})

// No status cards over the table: the status filter does that job. The money
// in what is shown sits beside the count in the filter bar.
describe('ประวัติทั้งหมด — ยอดรวมในแถบตัวกรอง', () => {
  it('ไม่มีการ์ดสถานะ แสดงยอดรวมต่อท้ายจำนวนรายการ', async () => {
    localStorage.clear()
    show()
    expect(await screen.findByText('GAC-0050')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /เซ็นครบ\s*\d/ })).toBeNull()
    expect(screen.getByText(/ยอดรวม/)).toBeInTheDocument()
  })
})

// Opening a document from the list and pressing กลับ used to land on page 1 with
// no filters: the list was rebuilt from nothing and the line had to be found again.
describe('ประวัติทั้งหมด — กดย้อนกลับแล้วอยู่ที่เดิม', () => {
  // 25 plain documents, ten to a page: GAC-100…GAC-109, then 110…119, then 120…124
  const many = Array.from({ length: 25 }, (_, i) => doc(`m${i}`, `GAC-${100 + i}`))
  beforeEach(() => { vi.mocked(listAllSubmissions).mockImplementation(() => Promise.resolve(many)) })
  afterEach(() => { vi.mocked(listAllSubmissions).mockImplementation(() => Promise.resolve(rows)) })

  it('กลับมาที่หน้าที่ดูอยู่ ไม่ใช่หน้าแรก', async () => {
    const first = show()
    await screen.findByText('GAC-100')
    fireEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }))
    expect(await screen.findByText('GAC-110')).toBeInTheDocument()

    first.unmount()                                  // off to a document…
    show()                                           // …and back
    expect(await screen.findByText('GAC-110')).toBeInTheDocument()
    expect(screen.queryByText('GAC-100')).toBeNull()
  })

  it('กลับมาพร้อมตัวกรองที่ค้นไว้ และหน้าที่เลือกในผลที่ค้น', async () => {
    const first = show()
    await screen.findByText('GAC-100')
    fireEvent.change(screen.getByPlaceholderText('ค้นหา เลขที่ / ชื่อฟอร์ม'), { target: { value: 'GAC-11' } })
    // GAC-110…119: exactly one page — and the search is still in the box on return
    expect(await screen.findByText('GAC-115')).toBeInTheDocument()
    expect(screen.queryByText('GAC-100')).toBeNull()

    first.unmount()
    show()
    expect(await screen.findByText('GAC-115')).toBeInTheDocument()
    expect(screen.queryByText('GAC-100')).toBeNull()
    expect(screen.getByPlaceholderText('ค้นหา เลขที่ / ชื่อฟอร์ม')).toHaveValue('GAC-11')
  })

  it('เปิดจากเมนูใหม่ ก็เริ่มที่หน้าแรกเหมือนเดิม ไม่หยิบของที่ค้างไว้มา', async () => {
    const first = show()
    await screen.findByText('GAC-100')
    fireEvent.click(screen.getByRole('button', { name: 'หน้าถัดไป' }))
    await screen.findByText('GAC-110')
    first.unmount()

    setNavAction('PUSH')                             // a click on the menu, not กลับ
    show()
    expect(await screen.findByText('GAC-100')).toBeInTheDocument()
    expect(screen.queryByText('GAC-110')).toBeNull()
  })

  it('ฉบับเก่าที่กางไว้ ยังกางอยู่เมื่อกลับมา', async () => {
    vi.mocked(listAllSubmissions).mockImplementation(() => Promise.resolve(rows))
    const first = show()
    fireEvent.click(await screen.findByRole('button', { name: /ดูฉบับก่อนหน้า 1 ฉบับ/ }))
    expect(await screen.findByText('GAC-0048')).toBeInTheDocument()

    first.unmount()
    show()
    expect(await screen.findByText('GAC-0048')).toBeInTheDocument()
  })
})
