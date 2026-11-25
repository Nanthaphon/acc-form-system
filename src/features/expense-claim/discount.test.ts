import { describe, expect, it } from 'vitest'
import { discLines, documentDiscount, lineDiscount, rowDiscRate, taxBases, taxSummary, ROW_DISC_AMT_KEY, ROW_DISC_RATE_KEY, ROW_VAT_KEY, ROW_WHT_RATE_KEY } from './calc'
import type { DocDiscount, ExpenseRow, FormColumn } from '../../types/schema'

const cols: FormColumn[] = [
  { key: 'detail', label: 'รายละเอียด', type: 'text' },
  { key: 'amount', label: 'จำนวนเงิน', type: 'number', isTotal: true },
]
const row = (amount: number, more: Partial<ExpenseRow> = {}): ExpenseRow => ({ detail: '', amount, ...more })
const items = [row(6000), row(4000)]
const sum = (d: DocDiscount | undefined, vat = false, wht = 0, scopes = {}, rows = items) =>
  taxSummary(10000, vat, wht, 0, taxBases(cols, rows, scopes, d))

describe('ส่วนลด — off before any tax', () => {
  it('changes nothing for a document without one', () => {
    expect(taxBases(cols, items, {})).toEqual({ vat: 10000, wht: 10000, ret: 10000 })
    expect(sum(undefined, true, 3)).toMatchObject({ discountAmount: 0, vatAmount: 700, whtAmount: 300, netTotal: 10400 })
  })

  it('a percentage of the whole document: VAT and withholding on what is left', () => {
    const t = sum({ type: 'percent', value: 10 }, true, 3)
    expect(t.discountAmount).toBe(1000)
    expect(t.vatAmount).toBe(630)      // 7% of 9,000
    expect(t.whtAmount).toBe(270)      // 3% of 9,000
    expect(t.netTotal).toBe(9360)      // 10,000 − 1,000 + 630 − 270
  })

  it('so many baht off the whole document — never more than it comes to', () => {
    expect(sum({ type: 'amount', value: 500 }, true).vatAmount).toBe(665)   // 7% of 9,500
    expect(sum({ type: 'amount', value: 500 }).netTotal).toBe(9500)
    expect(documentDiscount(10000, { type: 'amount', value: 20000 })).toBe(10000)
    expect(sum({ type: 'amount', value: 0 }).netTotal).toBe(10000)          // switched on, nothing typed
  })

  it('a document discount comes off taxes charged on some lines too, in proportion', () => {
    const rows = [row(6000, { [ROW_VAT_KEY]: 1 }), row(4000)]
    const b = taxBases(cols, rows, { vat: 'rows' }, { type: 'percent', value: 10 })
    expect(b.vat).toBe(5400)          // the ticked 6,000 less 10%
  })

  it('each line its own percentage, picked in the table', () => {
    const rows = [row(6000, { [ROW_DISC_RATE_KEY]: 10 }), row(4000, { [ROW_DISC_RATE_KEY]: 5 }), row(1000)]
    const b = taxBases(cols, rows, {}, { type: 'percent', value: 0, scope: 'rows' })
    expect(b.discount).toBe(800)      // 600 + 200
    expect(b.vat).toBe(10200)         // 11,000 − 800
    expect(discLines(b)).toEqual([
      { rate: 5, base: 4000, count: 1, amount: 200 },
      { rate: 10, base: 6000, count: 1, amount: 600 },
    ])
    expect(taxSummary(11000, true, 0, 0, b).netTotal).toBe(10914)   // 11,000 − 800 + 714
  })

  it('a line withheld at its own rate is withheld on that line after its discount', () => {
    const rows = [row(6000, { [ROW_DISC_RATE_KEY]: 10, [ROW_WHT_RATE_KEY]: 3 }), row(4000)]
    const b = taxBases(cols, rows, { wht: 'rows' }, { type: 'percent', value: 0, scope: 'rows' })
    expect(b.wht).toBe(5400)
    expect(taxSummary(10000, false, 3, 0, b).whtAmount).toBe(162)
  })

  it('a line can take so many baht off instead — never more than the line', () => {
    const rows = [row(6000, { [ROW_DISC_AMT_KEY]: 500 }), row(4000, { [ROW_DISC_RATE_KEY]: 10 }), row(300, { [ROW_DISC_AMT_KEY]: 1000 })]
    const b = taxBases(cols, rows, {}, { type: 'percent', value: 0, scope: 'rows' })
    expect(b.discFixed).toEqual({ count: 2, amount: 800 })   // 500 + the whole 300
    expect(b.discount).toBe(1200)                            // + 400 (10% of 4,000)
    expect(b.vat).toBe(9100)                                 // 10,300 − 1,200
    expect(lineDiscount(300, rows[2])).toBe(300)
  })

  it('a percentage wins over an amount left on the same line', () => {
    expect(lineDiscount(1000, row(1000, { [ROW_DISC_RATE_KEY]: 10, [ROW_DISC_AMT_KEY]: 999 }))).toBe(100)
  })

  it('reads a line rate safely', () => {
    expect(rowDiscRate(row(1, { [ROW_DISC_RATE_KEY]: '' }))).toBe(0)
    expect(rowDiscRate(row(1, { [ROW_DISC_RATE_KEY]: 150 }))).toBe(100)
  })
})
