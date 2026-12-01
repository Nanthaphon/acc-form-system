-- เซ็นตามลำดับ + ส่งกลับให้แก้ · ย้อนกลับได้ด้วย supabase/rollback/2026-12-01-undo-sequential-signing.sql · รันซ้ำได้
-- รันในโปรเจค Acc Documents
--
-- 1. ลำดับ: แต่ละช่องในเอกสารมี "seq" = ลำดับช่องลายเซ็นในฟอร์ม (หน้าเว็บส่งมาตอนส่งเซ็น)
--    ช่องที่ยังรอเซ็น "ถึงคิว" เมื่อไม่มีช่องที่รออยู่ก่อนหน้า — sign_document เซ็นได้เฉพาะช่องที่ถึงคิว
--    เอกสารที่ส่งก่อนมี seq: ช่องผู้เบิกมาก่อน แล้วตามลำดับในรายการ (ลำดับที่ส่งไว้)
-- 2. ส่งกลับให้แก้ (return_document): คนที่ถึงคิวกดส่งกลับพร้อมเหตุผล
--    ลายเซ็นที่เซ็นแล้วอยู่ครบ · ช่องที่รออยู่ถูกเอาออก (ไม่มีใครต้องรอแล้ว) · เก็บเหตุผลไว้ใน returned
--    ผู้เบิกส่งเซ็นใหม่เมื่อไหร่ returned ถูกล้างเอง
-- ไม่แตะลายเซ็นที่มีอยู่แล้ว

begin;

alter table submissions add column if not exists returned jsonb;

-- The order key of each line: its seq, or — sent before lines had one — the
-- requester's line first and the rest as they were listed.
create or replace function sign_turn_ok(sigs jsonb, block_id text) returns boolean
language sql immutable set search_path = public as $$
  with s as (
    select e, coalesce((e->>'seq')::numeric, case when e->>'blockId' = 'requester' then -1 else ord end) as k
      from jsonb_array_elements(coalesce(sigs, '[]'::jsonb)) with ordinality t(e, ord)
  )
  select not exists (
    select 1 from s mine, s earlier
     where mine.e->>'blockId' = block_id
       and earlier.e->>'status' = 'pending'
       and earlier.k < mine.k
  )
$$;

create or replace function sign_document(sub_id uuid, block_id text) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions; me profiles;
begin
  select * into r from submissions where id = sub_id for update;
  if not found then raise exception 'not found'; end if;
  select * into me from profiles where uid = auth.uid();
  if me."signatureImage" is null then raise exception 'no signature uploaded'; end if;
  -- Signed in order: someone earlier still has to sign first.
  if not sign_turn_ok(r.signatures, block_id) then raise exception 'NOT_YOUR_TURN'; end if;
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

-- As before, keeping each line's place in the order (seq); sending again clears a return.
create or replace function assign_signers(sub_id uuid, assignments jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions;
begin
  select * into r from submissions where id = sub_id for update;
  if not found then raise exception 'not found'; end if;
  if r."createdBy" <> auth.uid() then raise exception 'only the creator can assign signers'; end if;
  update submissions set returned = null, signatures = (
    select coalesce(jsonb_agg(x), '[]'::jsonb) from (
      select e as x from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e where e->>'status' = 'signed'
      union all
      select jsonb_strip_nulls(jsonb_build_object(
               'blockId', a->>'blockId',
               'blockLabel', a->>'blockLabel',
               'assignedUid', a->>'assignedUid',
               'assignedName', a->>'assignedName',
               'status', 'pending',
               'seq', a->'seq')) as x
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
  update submissions set signatures = '[]'::jsonb, returned = null where id = sub_id;
end $$;

-- The person whose turn it is sends the document back to the requester, with a reason.
create or replace function return_document(sub_id uuid, block_id text, reason text) returns void
language plpgsql security definer set search_path = public as $$
declare r submissions; me profiles; line jsonb;
begin
  if coalesce(trim(reason), '') = '' then raise exception 'RETURN_REASON_REQUIRED'; end if;
  select * into r from submissions where id = sub_id for update;
  if not found then raise exception 'not found'; end if;
  select e into line from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e
   where e->>'blockId' = block_id and e->>'assignedUid' = auth.uid()::text and e->>'status' = 'pending';
  if line is null then raise exception 'not assigned to sign this block'; end if;
  if not sign_turn_ok(r.signatures, block_id) then raise exception 'NOT_YOUR_TURN'; end if;
  select * into me from profiles where uid = auth.uid();
  update submissions set
    returned = jsonb_build_object(
      'at', (extract(epoch from now()) * 1000)::bigint,
      'byUid', auth.uid(),
      'byName', trim(coalesce(me."firstName", '') || ' ' || coalesce(me."lastName", '')),
      'blockLabel', line->>'blockLabel',
      'reason', trim(reason)),
    signatures = (
      select coalesce(jsonb_agg(e), '[]'::jsonb)
      from jsonb_array_elements(coalesce(r.signatures, '[]'::jsonb)) e
      where e->>'status' = 'signed')
  where id = sub_id;
end $$;

revoke all on function return_document(uuid, text, text) from public, anon;
grant execute on function return_document(uuid, text, text) to authenticated;

commit;

notify pgrst, 'reload schema';
