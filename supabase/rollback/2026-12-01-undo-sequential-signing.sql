-- ย้อนคืน supabase/2026-12-01-sequential-signing.sql — กลับไปเซ็นพร้อมกันได้ทุกช่อง และไม่มีส่งกลับ
-- (คัดลอกฟังก์ชันจากฐานข้อมูลจริงก่อนแก้ 2026-12-01)
-- คอลัมน์ returned ถูกลบด้วย: เหตุผลการส่งกลับที่เคยบันทึกไว้จะหายไป
-- seq ที่ติดอยู่ในลายเซ็นไม่เป็นปัญหา ฟังก์ชันเดิมไม่สนใจ

begin;

drop function if exists return_document(uuid, text, text);

create or replace function sign_document(sub_id uuid, block_id text) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions; me profiles;
begin
  select * into r from submissions where id = sub_id for update;
  if not found then raise exception 'not found'; end if;
  select * into me from profiles where uid = auth.uid();
  if me."signatureImage" is null then raise exception 'no signature uploaded'; end if;
  update submissions set signatures = (
    select coalesce(jsonb_agg(
      case when e->>'blockId' = block_id and e->>'assignedUid' = auth.uid()::text and e->>'status' = 'pending'
        then e || jsonb_build_object('status', 'signed', 'signatureImage', me."signatureImage", 'signedAt', (extract(epoch from now()) * 1000)::bigint)
        else e end), '[]'::jsonb)
    from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e
  ) where id = sub_id;
  if not exists (
    select 1 from jsonb_array_elements((select signatures from submissions where id = sub_id)) e
    where e->>'blockId' = block_id and e->>'assignedUid' = auth.uid()::text and e->>'status' = 'signed'
  ) then raise exception 'not assigned to sign this block'; end if;
end $$;

create or replace function assign_signers(sub_id uuid, assignments jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions;
begin
  select * into r from submissions where id = sub_id for update;
  if not found then raise exception 'not found'; end if;
  if r."createdBy" <> auth.uid() then raise exception 'only the creator can assign signers'; end if;
  update submissions set signatures = (
    select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select e as x from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e where e->>'status' = 'signed'
      union all
      select jsonb_build_object(
               'blockId', a->>'blockId',
               'blockLabel', a->>'blockLabel',
               'assignedUid', a->>'assignedUid',
               'assignedName', a->>'assignedName',
               'status', 'pending') as x
        from jsonb_array_elements(coalesce(assignments, '[]'::jsonb)) a
        where a->>'blockId' not in (
          select s->>'blockId' from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) s where s->>'status' = 'signed'
        )
    ) q
  ) where id = sub_id;
end $$;

create or replace function cancel_signing(sub_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions;
begin
  select * into r from submissions where id = sub_id for update;
  if not found or r."createdBy" <> auth.uid() then raise exception 'cannot cancel signing'; end if;
  if exists (
    select 1 from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e
    where e->>'status' = 'signed' and e->>'assignedUid' <> r."createdBy"::text
  ) then
    raise exception 'SIGNED_BY_OTHERS';
  end if;
  update submissions set signatures = '[]'::jsonb where id = sub_id;
end $$;

drop function if exists sign_turn_ok(jsonb, text);
alter table submissions drop column if exists returned;

commit;

notify pgrst, 'reload schema';
