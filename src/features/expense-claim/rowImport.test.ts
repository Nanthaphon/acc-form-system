import { describe, expect, it } from 'vitest'
import { importRows, isBlock, matchOption, parseClipboard, parseDate, parseNumber } from './rowImport'
import type { FormColumn } from '../../types/schema'

// The PC staff sheet the office pastes in, column for column.
const cols: FormColumn[] = [
  { key: 'date', label: 'วัน/เดือน/ปี ที่ต้องการเบิก', type: 'date' },
  { key: 'code', label: 'PC Code', type: 'text' },
  { key: 'name', label: 'PC Name', type: 'text' },
  { key: 'bank', label: 'ธนาคาร', type: 'select', options: ['SCB', 'KBANK', 'BBL'] },
  { key: 'acct', label: 'เลขบัญชี', type: 'text' },
  { key: 'detail', label: 'รายละเอียดการจ่าย', type: 'text' },
  { key: 'price', label: 'มูลค่าต่อหน่วย', type: 'number' },
  { key: 'total', label: 'จำนวนเงินรวม', type: 'calc', calc: { op: 'add', operands: ['price'] } as FormColumn['calc'], isTotal: true },
]

describe('reading what Excel puts on the clipboard', () => {
  it('splits rows and cells, and keeps a cell with a line break whole', () => {
    expect(parseClipboard('a\tb\r\nc\t"d\ne"\r\n')).toEqual([['a', 'b'], ['c', 'd\ne']])
    expect(parseClipboard('say ""hi""\tx')).toEqual([['say ""hi""', 'x']])
    expect(parseClipboard('"a""b"\tx')).toEqual([['a"b', 'x']])
  })
  it('tells a block of cells from one cell', () => {
    expect(isBlock('just one\n')).toBe(false)
    expect(isBlock('a\tb')).toBe(true)
    expect(isBlock('a\nb')).toBe(true)
  })
})

describe('values as Excel writes them', () => {
  it('numbers with commas, baht signs and blanks', () => {
    expect(parseNumber('1,299.96')).toBe(1299.96)
    expect(parseNumber('฿ 257')).toBe(257)
    expect(parseNumber('')).toBe('')
    expect(parseNumber('-')).toBe('')
    expect(parseNumber('(50)')).toBe(-50)
    expect(parseNumber('abc')).toBeNull()
  })
  it('dates in ค.ศ. or พ.ศ., ISO, or as an Excel serial', () => {
    expect(parseDate('11/11/2026')).toBe('2026-11-11')
    expect(parseDate('11/11/2569')).toBe('2026-11-11')
    expect(parseDate('5/1/69')).toBe('2026-01-05')
    expect(parseDate('2026-11-11')).toBe('2026-11-11')
    expect(parseDate('46337')).toBe('2026-11-11')
    expect(parseDate('31/02/2026')).toBeNull()
    expect(parseDate('')).toBe('')
  })
  it('a choice by its words, any case, or the code it starts with', () => {
    expect(matchOption('scb', ['SCB', 'KBANK'])).toBe('SCB')
    expect(matchOption('KTB', ['KTB กรุงไทย'])).toBe('KTB กรุงไทย')
    expect(matchOption('TTB', ['SCB'])).toBeNull()
  })
})

describe('rows from a block of cells', () => {
  const line = ['11/11/2026', 'HATPC260301', 'นางสาวสการัตน์', 'SCB', '4371814720', 'ค่าเดินทาง', '1,299.96', '1,299.96']

  it('places a block copied as the sheet sits, passing over the columns the form works out', () => {
    const r = importRows(cols, [line, ['11/11/2026', 'HATPC260503', 'นางสาวอุไร', 'SCB', '6445071696', 'ค่าเดินทาง', '1,086.00', '9,999']])
    expect(r.rows).toHaveLength(2)
    expect(r.rows[0]).toMatchObject({ date: '2026-11-11', code: 'HATPC260301', bank: 'SCB', acct: '4371814720', price: 1299.96, total: 0 })
    expect(r.rows[1].total).toBe(0)            // Excel's 9,999 is not taken: the form adds up its own
    expect(r.issues).toEqual([])
  })

  it('starts at the column pasted into', () => {
    const r = importRows(cols, [['HATPC1', 'สมชาย']], 1)
    expect(r.rows[0]).toMatchObject({ code: 'HATPC1', name: 'สมชาย', date: '' })
  })

  it('places a template by its headings, in any order', () => {
    const r = importRows(cols, [['มูลค่าต่อหน่วย', 'PC Name', 'ไม่รู้จัก'], ['500', 'สมหญิง', 'x'], ['', '', '']])
    expect(r.rows).toHaveLength(1)             // the blank line is left out
    expect(r.rows[0]).toMatchObject({ price: 500, name: 'สมหญิง' })
    expect(r.columns).toEqual(['มูลค่าต่อหน่วย', 'PC Name'])
  })

  it('says what it could not read, line by line, and keeps the rest', () => {
    const r = importRows(cols, [['31/02/2026', 'X', 'Y', 'TTB', '4.37E+09', 'd', 'abc']])
    expect(r.rows).toHaveLength(1)
    expect(r.issues.map(i => [i.line, i.column])).toEqual([
      [1, 'วัน/เดือน/ปี ที่ต้องการเบิก'], [1, 'ธนาคาร'], [1, 'เลขบัญชี'], [1, 'มูลค่าต่อหน่วย'],
    ])
    expect(r.rows[0].bank).toBe('TTB')         // kept, to be put right in the form
  })
})
