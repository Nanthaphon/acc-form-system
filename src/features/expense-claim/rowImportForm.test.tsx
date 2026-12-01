import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import ExpenseClaimForm from './ExpenseClaimForm'
import { importRows } from './rowImport'
import { buildTemplateXlsx, templateSheets } from './rowTemplate'
import { readSheet } from '../../shared/xlsx'
import type { ExpenseHeader, ExpenseRow, FormColumn } from '../../types/schema'

const cols: FormColumn[] = [
  { key: 'name', label: 'PC Name', type: 'text' },
  { key: 'bank', label: 'ธนาคาร', type: 'select', options: ['SCB', 'KBANK'] },
  { key: 'acct', label: 'เลขบัญชี', type: 'text' },
  { key: 'price', label: 'จำนวนเงิน', type: 'number', isTotal: true },
  { key: 'net', label: 'สุทธิ', type: 'calc', calc: { op: 'add', operands: ['price'] } },
]
const header: ExpenseHeader = { subject: '', categories: [], companyId: '', firstName: '', lastName: '', position: '', job: '' }
const blank: ExpenseRow = { name: '', bank: '', acct: '', price: '', net: 0 }

const show = (items: ExpenseRow[] = [blank]) => {
  const onItemsChange = vi.fn()
  render(<ExpenseClaimForm formName="ใบเบิก PC" header={header} items={items} columns={cols} onHeaderChange={() => {}} onItemsChange={onItemsChange} />)
  return { onItemsChange }
}
const paste = (target: HTMLElement, text: string) =>
  fireEvent.paste(target, { clipboardData: { getData: () => text } })

describe('pasting lines from Excel into the table', () => {
  it('shows what is coming in, and puts it in the table only when confirmed', () => {
    const { onItemsChange } = show()
    paste(screen.getByLabelText('PC Name รายการที่ 1'), 'สมชาย\tSCB\t0123456789\t1,000\nสมหญิง\tKBANK\t9876543210\t500.50\n')
    const dialog = screen.getByRole('dialog', { name: 'นำข้อมูลเข้าตาราง' })
    expect(within(dialog).getByText('2')).toBeInTheDocument()
    expect(within(dialog).getByText('1,500.50')).toBeInTheDocument()
    expect(onItemsChange).not.toHaveBeenCalled()
    fireEvent.click(within(dialog).getByRole('button', { name: 'เติมลงตาราง' }))
    const rows = onItemsChange.mock.calls[0][0]
    expect(rows).toHaveLength(2)                // the empty line it started with is gone
    expect(rows[0]).toMatchObject({ name: 'สมชาย', bank: 'SCB', acct: '0123456789', price: 1000 })
  })

  it('leaves a single value to be pasted as usual', () => {
    show()
    paste(screen.getByLabelText('PC Name รายการที่ 1'), 'สมชาย')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('adds after the lines already typed — or replaces them, if asked', () => {
    const typed = { ...blank, name: 'เดิม', price: 10 }
    const { onItemsChange } = show([typed])
    paste(screen.getByLabelText('PC Name รายการที่ 1'), 'ใหม่\tSCB\t1\t5\nใหม่2\tSCB\t2\t6')
    fireEvent.click(screen.getByRole('button', { name: 'เติมลงตาราง' }))
    expect(onItemsChange.mock.calls[0][0].map((r: ExpenseRow) => r.name)).toEqual(['เดิม', 'ใหม่', 'ใหม่2'])
    paste(screen.getByLabelText('PC Name รายการที่ 1'), 'ใหม่\tSCB\t1\t5\nใหม่2\tSCB\t2\t6')
    fireEvent.click(screen.getByRole('radio', { name: 'แทนที่รายการเดิม' }))
    fireEvent.click(screen.getByRole('button', { name: 'เติมลงตาราง' }))
    expect(onItemsChange.mock.calls[1][0].map((r: ExpenseRow) => r.name)).toEqual(['ใหม่', 'ใหม่2'])
  })

  it('lists what it could not read before anything goes in', () => {
    show()
    paste(screen.getByLabelText('PC Name รายการที่ 1'), 'ก\tTTB\t4.37E+09\tabc\nข\tSCB\t1\t2')
    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText(/ตรวจ 3 จุดหลังเติม/)).toBeInTheDocument()
    expect(within(dialog).getByText(/ธนาคาร: "TTB" ไม่มีในตัวเลือก/)).toBeInTheDocument()
  })

  it('offers the template and the file import beside the table', () => {
    show()
    expect(screen.getByRole('button', { name: /ดาวน์โหลดเทมเพลต/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /นำเข้าไฟล์/ })).toBeInTheDocument()
  })
})

describe('the Excel template', () => {
  it('heads the columns someone types into — not the ones the form works out', () => {
    const [main, lists] = templateSheets(cols)
    expect(main.rows[0]).toEqual(['PC Name', 'ธนาคาร', 'เลขบัญชี', 'จำนวนเงิน'].map(v => ({ v, s: 'head' })))
    expect(main.validations?.[0]).toMatchObject({ sqref: 'B2:B1000', type: 'list' })
    expect(lists).toMatchObject({ name: 'ตัวเลือก', hidden: true })
  })

  it('a filled-in template comes back into the right columns by its headings', async () => {
    const bytes = await buildTemplateXlsx(cols)
    const grid = await readSheet(bytes.buffer as ArrayBuffer)
    expect(grid[0]).toEqual(['PC Name', 'ธนาคาร', 'เลขบัญชี', 'จำนวนเงิน'])
    const r = importRows(cols, [...grid, ['สมชาย', 'SCB', '0012345', '250']])
    expect(r.rows).toEqual([{ ...blank, name: 'สมชาย', bank: 'SCB', acct: '0012345', price: 250 }])
  })
})
