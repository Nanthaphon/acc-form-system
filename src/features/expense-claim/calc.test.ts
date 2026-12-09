import { describe, it, expect } from 'vitest'
import { computeRow, computeColumnTotals, grandTotal, bahtTextForRows, rowHasNumbers, round2, taxSummary, printWidthsMm, totalColumn, mmToPct, pctToMm, wholePctWidth } from './calc'
import { EXPENSE_CLAIM_DEFAULT_COLUMNS, emptyRow } from '../../types/schema'
import type { FormColumn } from '../../types/schema'

const cols = EXPENSE_CLAIM_DEFAULT_COLUMNS

describe('computeRow', () => {
  it('คำนวณคอลัมน์ calc ตามลำดับ (27 × 500 → 13500 / 405 / 13095)', () => {
    const r = computeRow(cols, { ...emptyRow(cols), workDays: 27, ratePerDay: 500 })
    expect(r.amountBeforeWht).toBe(13500)
    expect(r.wht3).toBe(405)
    expect(r.amountNet).toBe(13095)
  })
})

describe('computeColumnTotals', () => {
  it('รวมแต่ละคอลัมน์ตัวเลข/คำนวณสำหรับ 2 รายการ', () => {
    const rows = [
      { ...emptyRow(cols), workDays: 27, ratePerDay: 500 },
      { ...emptyRow(cols), workDays: 25, ratePerDay: 500 },
    ]
    const t = computeColumnTotals(cols, rows)
    expect(t.amountBeforeWht).toBe(26000)
    expect(t.wht3).toBe(780)
    expect(t.amountNet).toBe(25220)
  })

  it('keeps pay and refund totals separate when negative differences become zero', () => {
    const columns: FormColumn[] = [
      { key: 'paid', label: 'ยอดที่โอนจริง', type: 'number' },
      { key: 'due', label: 'ยอดที่ถูกต้อง', type: 'number' },
      { key: 'pay', label: 'จ่ายพีซีเพิ่ม', type: 'calc', calc: { op: 'subtract', a: 'due', b: 'paid', floorAtZero: true } },
      { key: 'refund', label: 'พีซีต้องคืน', type: 'calc', calc: { op: 'subtract', operands: ['paid', 'due'], floorAtZero: true } },
      { key: 'difference', label: 'ผลต่างสุทธิ', type: 'calc', calc: { op: 'subtract', operands: ['due', 'paid'] } },
    ]
    const rows = [{ paid: 400, due: 500 }, { paid: 600, due: 500 }]
    expect(computeRow(columns, rows[0])).toMatchObject({ pay: 100, refund: 0, difference: 100 })
    expect(computeRow(columns, rows[1])).toMatchObject({ pay: 0, refund: 100, difference: -100 })
    expect(computeColumnTotals(columns, rows)).toMatchObject({ pay: 100, refund: 100, difference: 0 })
    expect(computeRow(columns, { paid: '', due: 500 })).toMatchObject({ pay: 0, refund: 0 })
    expect(computeRow(columns, { paid: 0, due: 500 }).pay).toBe(500)
  })
})

describe('grandTotal + bahtTextForRows', () => {
  it('ยอดรวมจากคอลัมน์ isTotal + ตัวอักษรไทย', () => {
    const rows = [
      { ...emptyRow(cols), workDays: 27, ratePerDay: 500 },
      { ...emptyRow(cols), workDays: 25, ratePerDay: 500 },
    ]
    expect(grandTotal(cols, rows)).toBe(25220)
    expect(bahtTextForRows(cols, rows)).toBe('สองหมื่นห้าพันสองร้อยยี่สิบบาทถ้วน')
  })
})

describe('round2', () => {
  it('ปัด 2 ตำแหน่ง', () => expect(round2(405.005)).toBe(405.01))
})

describe('taxSummary', () => {
  it('VAT 7% + หัก ณ ที่จ่าย 3% จากยอดก่อนภาษี', () => {
    expect(taxSummary(10000, true, 3)).toMatchObject({ subtotal: 10000, vatAmount: 700, whtAmount: 300, retentionAmount: 0, netAfterTax: 10400, netTotal: 10400 })
  })
  it('หัก ณ ที่จ่าย 5% อย่างเดียว', () => {
    expect(taxSummary(10000, false, 5)).toMatchObject({ subtotal: 10000, vatAmount: 0, whtAmount: 500, retentionAmount: 0, netTotal: 9500 })
  })
  it('ไม่ติ๊กอะไร = ยอดสุทธิเท่ายอดรวม', () => {
    expect(taxSummary(10000)).toMatchObject({ subtotal: 10000, vatAmount: 0, whtAmount: 0, retentionAmount: 0, netTotal: 10000 })
  })
})

describe('taxSummary — ค่าประกันงาน', () => {
  // The paper form the accounting team uses: 58,500 + VAT 7% − 3% − 5% ค่าประกันงาน
  it('matches the printed form, to the satang', () => {
    const t = taxSummary(58500, true, 3, 5)
    expect(t.vatAmount).toBe(4095)
    expect(t.whtAmount).toBe(1755)
    expect(t.retentionAmount).toBe(2925)
    expect(t.netTotal).toBe(57915)
  })
  it('is held back on the pre-VAT amount, like withholding', () => {
    expect(taxSummary(1000, true, 0, 5).retentionAmount).toBe(50)
  })
  it('stays out of the way when it is not used', () => {
    const t = taxSummary(1000, true, 3)
    expect(t.retentionAmount).toBe(0)
    expect(t.netTotal).toBe(round2(1000 + 70 - 30))
  })
  it('rounds to satang', () => {
    expect(taxSummary(333.33, false, 0, 5).retentionAmount).toBe(16.67)
  })
})

describe('formula order', () => {
  const cols: FormColumn[] = [
    { key: 'net', label: 'สุทธิ', type: 'calc', calc: { op: 'subtract', operands: ['gross', 'fee'] } },
    { key: 'gross', label: 'ก่อนหัก', type: 'calc', calc: { op: 'multiply', operands: ['days', 'rate'] } },
    { key: 'fee', label: 'ค่าธรรมเนียม', type: 'calc', calc: { op: 'percent', a: 'gross', percent: 3 } },
    { key: 'days', label: 'วัน', type: 'number' },
    { key: 'rate', label: 'วันละ', type: 'number' },
  ]

  // Moving a calc column above the one it reads used to silently make it 0.
  it('resolves a formula that names a column placed later in the table', () => {
    const r = computeRow(cols, { days: 27, rate: 500 })
    expect(r.gross).toBe(13500)
    expect(r.fee).toBe(405)
    expect(r.net).toBe(13095)
  })

  it('settles a formula that refers back to itself at 0 instead of looping', () => {
    const loop: FormColumn[] = [
      { key: 'a', label: 'a', type: 'calc', calc: { op: 'add', operands: ['b'] } },
      { key: 'b', label: 'b', type: 'calc', calc: { op: 'add', operands: ['a'] } },
    ]
    expect(computeRow(loop, {}).a).toBe(0)
  })
})

describe('printWidthsMm', () => {
  // A width is millimetres on the sheet, not a share of it.
  it('gives a column exactly what was set and shares the rest', () => {
    const { seq, cols } = printWidthsMm(10, [25, undefined, undefined], 177)
    expect(seq).toBe(10)
    expect(cols[0]).toBe(25)
    expect(cols[1]).toBe(71) // (177 − 35) ÷ 2
    expect(cols[2]).toBe(71)
    expect(seq + cols.reduce((a, b) => a + b, 0)).toBe(177)
  })

  it('stretches the last column when every width is set but the table falls short', () => {
    const { seq, cols } = printWidthsMm(50, [20], 177)
    expect(seq).toBe(50)
    expect(cols[0]).toBe(127) // 20 + the 107mm left over
  })

  it('scales everything down rather than running off the page', () => {
    const { seq, cols } = printWidthsMm(20, [100, 100, 100], 177)
    const total = seq + cols.reduce((a, b) => a + b, 0)
    expect(total).toBeCloseTo(177, 5)
    expect(cols[0]).toBeCloseTo(cols[1], 5) // the proportions survive
    expect(seq).toBeLessThan(20)
  })

  it('keeps a shared column usable when the fixed ones already fill the page', () => {
    const { seq, cols } = printWidthsMm(10, [170, undefined], 177)
    expect(cols[1]).toBeGreaterThan(0)
    expect(seq + cols[0] + cols[1]).toBeCloseTo(177, 5) // scaled to fit, nothing off the page
  })
})

describe('totalColumn', () => {
  const c = (key: string, type: FormColumn['type'], isTotal?: boolean): FormColumn =>
    ({ key, label: key, type, isTotal })

  it('uses the column the form marked', () => {
    expect(totalColumn([c('a', 'number'), c('b', 'number', true), c('z', 'calc')])?.key).toBe('b')
  })

  it('ignores a mark that landed on a text column', () => {
    expect(totalColumn([c('note', 'text', true), c('sum', 'number')])?.key).toBe('sum')
  })

  // A form built before the picker existed has nothing marked.
  it('falls back to the last calc column, then the last number column', () => {
    expect(totalColumn([c('n', 'number'), c('x', 'calc'), c('y', 'calc')])?.key).toBe('y')
    expect(totalColumn([c('n1', 'number'), c('n2', 'number'), c('t', 'text')])?.key).toBe('n2')
    expect(totalColumn([c('t', 'text')])).toBeUndefined()
  })
})

// The shape the paper form uses: วันทำงาน × วันละ, 3% off it, and the net as the
// document total (supabase/2026-10-02-amount-columns-gac69-005.sql builds it).
describe('วันทำงาน × วันละ with the 3% line', () => {
  const cols: FormColumn[] = [
    { key: 'days', label: 'วันทำงาน', type: 'number' },
    { key: 'rate', label: 'วันละ', type: 'number' },
    { key: 'amountBefore', label: 'จำนวนเงินก่อนหัก', type: 'calc', calc: { op: 'multiply', operands: ['days', 'rate'] } },
    { key: 'whtAmount', label: 'หักภาษี ณ ที่จ่าย 3%', type: 'calc', calc: { op: 'percent', a: 'amountBefore', percent: 3 } },
    { key: 'amountNet', label: 'จำนวนเงินรวม', type: 'calc', isTotal: true, calc: { op: 'subtract', operands: ['amountBefore', 'whtAmount'] } },
  ]

  it('multiplies the row and takes 3% off it', () => {
    const r = computeRow(cols, { days: 2, rate: 500 })
    expect(r.amountBefore).toBe(1000)
    expect(r.whtAmount).toBe(30)
    expect(r.amountNet).toBe(970)
  })

  it('totals the marked column, not the rate', () => {
    const rows = [{ days: 2, rate: 500 }, { days: 1, rate: 1000 }]
    expect(grandTotal(cols, rows)).toBe(1940) // 970 + 970
    expect(bahtTextForRows(cols, rows)).toBe('หนึ่งพันเก้าร้อยสี่สิบบาทถ้วน')
  })
})

// What the form ends up with once the per-row 3% line is dropped: one money
// column, and the withholding handled under the table instead.
describe('one money column with the tax under the table', () => {
  const cols: FormColumn[] = [
    { key: 'days', label: 'วันทำงาน', type: 'number' },
    { key: 'rate', label: 'วันละ', type: 'number' },
    { key: 'amountBefore', label: 'จำนวนเงิน', type: 'calc', isTotal: true, calc: { op: 'multiply', operands: ['days', 'rate'] } },
  ]

  it('multiplies the row and totals the money column, not the rate', () => {
    const rows = [{ days: 2, rate: 500 }, { days: 3, rate: 1000 }]
    expect(computeRow(cols, rows[0]).amountBefore).toBe(1000)
    expect(grandTotal(cols, rows)).toBe(4000)
    expect(bahtTextForRows(cols, rows)).toBe('สี่พันบาทถ้วน')
  })

  it('takes the 3% off the whole claim, as the document does', () => {
    const tax = taxSummary(4000, false, 3)
    expect(tax.whtAmount).toBe(120)
    expect(tax.netTotal).toBe(3880)
  })
})

describe('rowHasNumbers', () => {
  it('แถวที่ยังไม่ได้กรอกตัวเลข ถือว่าว่าง', () => {
    expect(rowHasNumbers(cols, emptyRow(cols))).toBe(false)
  })

  it('กรอกตัวเลขแม้ช่องเดียว ถือว่ามีข้อมูล (รวมเลข 0 ที่พิมพ์เอง)', () => {
    expect(rowHasNumbers(cols, { ...emptyRow(cols), workDays: 1 })).toBe(true)
    expect(rowHasNumbers(cols, { ...emptyRow(cols), workDays: 0 })).toBe(true)
  })

  it('ฟอร์มที่ไม่มีคอลัมน์ตัวเลขเลย ไม่ต้องรออะไร', () => {
    const textOnly: FormColumn[] = [{ key: 'detail', label: 'รายละเอียด', type: 'text' }]
    expect(rowHasNumbers(textOnly, emptyRow(textOnly))).toBe(true)
  })
})

describe('emptyRow', () => {
  it('ช่องตัวเลขเริ่มต้นเป็นค่าว่าง ไม่ใช่เลข 0', () => {
    const r = emptyRow(cols)
    expect(r.workDays).toBe('')
    expect(r.ratePerDay).toBe('')
  })

  it('ช่องว่างไม่ถูกนับในการคูณ: วันละ 1,000 โดยยังไม่กรอกวันทำงาน = 1,000', () => {
    const r = computeRow(cols, { ...emptyRow(cols), ratePerDay: 1000 })
    expect(r.amountBeforeWht).toBe(1000)
  })

  it('กรอกวันทำงาน 2 วัน วันละ 1,000 = 2,000', () => {
    const r = computeRow(cols, { ...emptyRow(cols), workDays: 2, ratePerDay: 1000 })
    expect(r.amountBeforeWht).toBe(2000)
  })

  it('เลข 0 ที่พิมพ์เองยังนับ: วันทำงาน 0 = 0', () => {
    const r = computeRow(cols, { ...emptyRow(cols), workDays: 0, ratePerDay: 1000 })
    expect(r.amountBeforeWht).toBe(0)
  })

  it('ยังไม่กรอกอะไรเลย = 0', () => {
    expect(computeRow(cols, emptyRow(cols)).amountBeforeWht).toBe(0)
  })

  it('ยอดรวมของเอกสารนับแถวที่กรอกแค่วันละด้วย', () => {
    expect(grandTotal(cols, [{ ...emptyRow(cols), ratePerDay: 1000 }, { ...emptyRow(cols), workDays: 2, ratePerDay: 1000 }])).toBe(2910)
  })
})

describe('column widths in whole percent', () => {
  it('shows a width as whole percent, never with a decimal', () => {
    expect(mmToPct(40)).toBe(21)          // 21.05%
    expect(mmToPct(pctToMm(7))).toBe(7)
  })

  it('cuts a width saved with a decimal down to whole percent: 10.5% is 10%', () => {
    expect(wholePctWidth(pctToMm(10.5))).toBeCloseTo(pctToMm(10), 9)
    expect(wholePctWidth(pctToMm(7))).toBeCloseTo(pctToMm(7), 9)     // already whole: kept, not floored to 6
    expect(wholePctWidth(pctToMm(0.6))).toBeUndefined()              // under 1%: left to share automatically
    expect(wholePctWidth(undefined)).toBeUndefined()
  })
})
