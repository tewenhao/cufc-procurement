-- Supplier price lists, such as UNIC's termly bulk-buy order form. Armourers
-- upload the spreadsheet each term; the research agent offers matching items
-- alongside web results.

create table public.price_list_items (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers (id) on delete cascade,
  sku text not null,
  name text not null,
  section text,
  url text,
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  currency char(3) not null,
  list_date date,
  source_file text,
  imported_at timestamptz not null default now(),
  unique (supplier_id, sku)
);
create index price_list_items_supplier_idx on public.price_list_items (supplier_id);

alter table public.price_list_items enable row level security;
create policy "Everyone signed in can see price lists" on public.price_list_items
  for select to authenticated using (true);
-- Writes only through import_price_list, which logs one audit event per import.
revoke insert, update, delete, truncate on public.price_list_items from anon, authenticated;

-- Which price list row an option came from. Deliberately not a foreign key:
-- listings are write-once, and a later import may remove the row. The
-- listing's evidence keeps the SKU, price and list date as seen.
alter table public.listings add column price_list_item_id uuid;

-- Replaces a supplier's price list in one go. p_items is a JSON array of
-- {sku, name, section, price, url}. Duplicate SKUs keep the last row.
create function public.import_price_list(
  p_supplier_id uuid,
  p_items jsonb,
  p_currency text,
  p_list_date date,
  p_source_file text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if public.my_role() is distinct from 'armourer' then
    raise exception 'Only armourers can import price lists' using errcode = '42501';
  end if;
  if not exists (select 1 from public.suppliers where id = p_supplier_id) then
    raise exception 'Supplier not found' using errcode = '23503';
  end if;
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'The price list has no items' using errcode = '22023';
  end if;
  if p_currency !~ '^[A-Za-z]{3}$' then
    raise exception 'Currency must be a 3-letter code' using errcode = '22023';
  end if;

  -- Upsert by SKU so unchanged items keep their id, then drop the rest.
  drop table if exists pg_temp.new_items;
  create temp table new_items on commit drop as
  select distinct on (sku) sku, name, section, url, price
  from (
    select
      ord,
      trim(x ->> 'sku') as sku,
      trim(x ->> 'name') as name,
      nullif(trim(x ->> 'section'), '') as section,
      case when x ->> 'url' ~ '^https?://' then x ->> 'url' end as url,
      (x ->> 'price')::numeric as price
    from jsonb_array_elements(p_items) with ordinality as t(x, ord)
  ) rows
  where sku <> '' and name <> '' and price >= 0
  order by sku, ord desc;

  insert into public.price_list_items as p
    (supplier_id, sku, name, section, url, unit_price, currency, list_date, source_file, imported_at)
  select p_supplier_id, sku, name, section, url, price, upper(p_currency), p_list_date, p_source_file, now()
  from pg_temp.new_items
  on conflict (supplier_id, sku) do update set
    name = excluded.name,
    section = excluded.section,
    url = excluded.url,
    unit_price = excluded.unit_price,
    currency = excluded.currency,
    list_date = excluded.list_date,
    source_file = excluded.source_file,
    imported_at = excluded.imported_at;
  get diagnostics v_count = row_count;

  delete from public.price_list_items p
  where p.supplier_id = p_supplier_id
    and not exists (select 1 from pg_temp.new_items n where n.sku = p.sku);

  perform public.log_event(
    'price_list.imported',
    'suppliers',
    p_supplier_id,
    jsonb_build_object(
      'items', v_count,
      'currency', upper(p_currency),
      'list_date', p_list_date,
      'file', p_source_file
    )
  );
  return v_count;
end;
$$;
revoke all on function public.import_price_list(uuid, jsonb, text, date, text) from public;
grant execute on function public.import_price_list(uuid, jsonb, text, date, text) to authenticated;
