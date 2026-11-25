-- ย้อนคืน supabase/2026-11-25b-form-discount.sql — เอาสวิตช์เปิดใช้ส่วนลดออก
-- เอกสารที่ใส่ส่วนลดไว้แล้วยังมีส่วนลดอยู่ใน header ของตัวเอง (ยอดเดิมไม่เปลี่ยน)

alter table form_settings drop column if exists "allowDiscount";

notify pgrst, 'reload schema';
