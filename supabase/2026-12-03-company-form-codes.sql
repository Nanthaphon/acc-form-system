-- NULL keeps the default: existing G/B form codes follow the selected company.
-- A form can explicitly opt into either mode in its settings.
do $$
begin
  alter table public.form_settings
    add column if not exists "companyFormCode" boolean;

  -- Seed only when the column is introduced so a rerun respects admin settings.
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'companies' and column_name = 'formCodePrefix'
  ) then
    alter table public.companies
      add column "formCodePrefix" text unique check ("formCodePrefix" ~ '^[A-Z]$');

    update public.companies
    set "formCodePrefix" = case id when 'globe' then 'G' when 'besthrm' then 'B' end
    where id in ('globe', 'besthrm');
  end if;
end
$$;
