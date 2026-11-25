-- ส่วนลดในฟอร์มเบิก: สวิตช์ "เปิดใช้ส่วนลด" ต่อฟอร์ม (หน้าตั้งค่าฟอร์ม)
-- ย้อนกลับได้ด้วย supabase/rollback/2026-11-25-undo-form-discount.sql · รันซ้ำได้
--
-- เพิ่มคอลัมน์เดียว ค่าเริ่มต้นปิด — ทุกฟอร์มเดิมหน้าตาและยอดเหมือนเดิมจนกว่าแอดมินจะเปิด
-- ส่วนลดของแต่ละเอกสารเก็บอยู่ใน header (JSON) ของเอกสารเอง ไม่ต้องเพิ่มคอลัมน์อื่น

alter table form_settings add column if not exists "allowDiscount" boolean not null default false;

notify pgrst, 'reload schema';
