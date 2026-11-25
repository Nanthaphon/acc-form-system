import { describe, it, expect, vi } from 'vitest'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { optionLabels, pickOption } from '../../components/SelectMenu.testing'
import ExpenseClaimForm from './ExpenseClaimForm'
import ExpenseClaimPreview from './ExpenseClaimPreview'
import { ROW_DISC_AMT_KEY, ROW_DISC_RATE_KEY } from './calc'
import type { ExpenseHeader, ExpenseRow, FormColumn, FormSettings } from '../../types/schema'
import { EXPENSE_CLAIM_DEFAULTS } from '../../types/schema'

const cols: FormColumn[] = [
  { key: 'detail', label: 'รายละเอียด', type: 'text' },
  { key: 'amount', label: 'จำนวนเงิน', type: 'number', isTotal: true },
]
const base: ExpenseHeader = { subject: '', categories: [], companyId: 'globe', firstName: '', lastName: '', position: '', job: '' }
const items: ExpenseRow[] = [{ detail: 'a', amount: 6000 }, { detail: 'b', amount: 4000 }]

const show = (header: ExpenseHeader, rows = items) => {
  const onHeaderChange = vi.fn(), onItemsChange = vi.fn()
  render(<ExpenseClaimForm header={header} items={rows} columns={cols}
    onHeaderChange={onHeaderChange} onItemsChange={onItemsChange} />)
  return { onHeaderChange, onItemsChange }
}
const discRow = () => screen.getByRole('switch', { name: 'ส่วนลด' }).closest('[data-tax-row]') as HTMLElement

describe('ส่วนลด on the fill-in form', () => {
  it('is on every form, off until switched on — like withholding and ค่าประกันงาน', () => {
    show(base)
    expect(screen.getByRole('switch', { name: 'ส่วนลด' })).toHaveAttribute('aria-checked', 'false')
    expect(within(discRow()).getByText('ปิดอยู่')).toBeInTheDocument()
  })

  it('sits first, above VAT — it comes off before any tax', () => {
    show(base)
    const names = screen.getAllByRole('switch').map(s => s.getAttribute('aria-label'))
    expect(names[0]).toBe('ส่วนลด')
  })

  it('switched on, takes a percentage — or baht — off the whole document', () => {
    const { onHeaderChange } = show(base)
    fireEvent.click(screen.getByRole('switch', { name: 'ส่วนลด' }))
    expect(onHeaderChange).toHaveBeenLastCalledWith(expect.objectContaining({ discount: { type: 'percent', value: 0 } }))
  })

  it('shows what it comes to, and the net after it', () => {
    show({ ...base, discount: { type: 'percent', value: 10 } })
    expect(within(discRow()).getByText('−1,000.00')).toBeInTheDocument()
    expect(screen.getByText('9,000.00 บาท')).toBeInTheDocument()
  })

  it('changes unit with the % / บาท choice', () => {
    const { onHeaderChange } = show({ ...base, discount: { type: 'percent', value: 10 } })
    fireEvent.click(within(discRow()).getByRole('radio', { name: 'บาท' }))
    expect(onHeaderChange).toHaveBeenLastCalledWith(expect.objectContaining({ discount: { type: 'amount', value: 0 } }))
  })

  it('picked line by line: each line chooses its own rate in the table', () => {
    const { onItemsChange } = show({ ...base, discount: { type: 'percent', value: 0, scope: 'rows' } })
    const pick = screen.getByRole('combobox', { name: 'ส่วนลด รายการที่ 1' })
    expect(optionLabels(pick)).toEqual(['ไม่ลด', '5%', '10%', '15%', '20%', 'อื่นๆ (%)', 'จำนวนเงิน (บาท)'])
    pickOption(pick, '10')
    expect(onItemsChange.mock.calls.at(-1)![0][0][ROW_DISC_RATE_KEY]).toBe(10)
  })
})

describe('ส่วนลดรายบรรทัดเป็นจำนวนเงิน', () => {
  const byLine = { ...base, discount: { type: 'percent' as const, value: 0, scope: 'rows' as const } }
  it('a line can take so many baht off instead of a percentage', () => {
    const { onItemsChange } = show(byLine)
    pickOption(screen.getByRole('combobox', { name: 'ส่วนลด รายการที่ 1' }), 'amount')
    expect(onItemsChange.mock.calls.at(-1)![0][0]).toMatchObject({ [ROW_DISC_RATE_KEY]: '', [ROW_DISC_AMT_KEY]: '' })
  })

  it('reads a line given baht as จำนวนเงิน, with its amount in the box', () => {
    const { onItemsChange } = show(byLine, [{ detail: 'a', amount: 6000, [ROW_DISC_AMT_KEY]: 500 }, { detail: 'b', amount: 4000 }])
    expect(screen.getByRole('combobox', { name: 'ส่วนลด รายการที่ 1' })).toHaveAttribute('data-value', 'amount')
    // The narrow column's box reads the short word, not a cut-off จำนวนเงิน.
    expect(screen.getByRole('combobox', { name: 'ส่วนลด รายการที่ 1' })).toHaveTextContent(/^บาท$/)
    const box = screen.getByRole('spinbutton', { name: 'ส่วนลด รายการที่ 1 (บาท)' })
    expect(box).toHaveValue(500)
    fireEvent.change(box, { target: { value: '750' } })
    expect(onItemsChange.mock.calls.at(-1)![0][0][ROW_DISC_AMT_KEY]).toBe(750)
    expect(within(discRow()).getByText('−500.00')).toBeInTheDocument()
  })
})

describe('ส่วนลด on the printed sheet', () => {
  const settings: FormSettings = { ...EXPENSE_CLAIM_DEFAULTS, columns: cols }
  it('prints the discount above the taxes, and the net after it', () => {
    render(<ExpenseClaimPreview company={null} docNumber="X" settings={settings} header={{ ...base, discount: { type: 'percent', value: 10 }, vat: true }} items={items} />)
    expect(screen.getByText('ส่วนลด 10%')).toBeInTheDocument()
    expect(screen.getAllByText('-1,000.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('630.00').length).toBeGreaterThan(0)     // VAT on 9,000
  })
})
