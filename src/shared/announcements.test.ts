import { describe, expect, it } from 'vitest'

describe('splitItem', () => {
  it('takes the words before the first colon or dash as the heading', async () => {
    const { splitItem } = await import('./announcements')
    expect(splitItem('สถานะเปลี่ยนเองทันที: ไม่ต้องกดรีเฟรช')).toEqual({ head: 'สถานะเปลี่ยนเองทันที', rest: 'ไม่ต้องกดรีเฟรช' })
    expect(splitItem('ปุ่มกลับ — กลับไปหน้าที่กดมา')).toEqual({ head: 'ปุ่มกลับ', rest: 'กลับไปหน้าที่กดมา' })
    expect(splitItem('ไม่มีหัวข้อแยก')).toEqual({ head: 'ไม่มีหัวข้อแยก', rest: '' })
  })
})
