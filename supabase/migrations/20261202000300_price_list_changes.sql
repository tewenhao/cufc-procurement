-- Price list uploads: keep the code printed on the order form, and report
-- what changed since the last upload.
--
-- Some order forms reuse one code for different products. The app gives
-- each a distinct SKU (e.g. UF-2044-800N and UF-2044-350N) and keeps the
-- printed code in order_code, for filling in the form.

alter table public.price_list_items add column order_code text;
-- Rows from before this change: strip the old " (2)" style suffix.
update public.price_list_items set order_code = regexp_replace(sku, ' \(\d+\)$', '');
alter table public.price_list_items alter column order_code set not null;

-- Now returns a summary of the changes instead of a count.
drop function public.import_price_list(uuid, jsonb, text, date, text);

-- Replaces a supplier's price list. p_items is a JSON array of
-- {sku, order_code, name, section, price, url}; order_code defaults to sku.
-- Duplicate SKUs keep the last row.
--
-- Compares the new list with the old one. A product whose SKU changed but
-- whose printed code and name didn't (e.g. UF-2044 became UF-2044-800N when
-- the form started reusing the code) keeps its row and is reported as
-- recoded, not as removed and added.
--
-- Returns and logs {items, first, added, removed, price_changed, renamed,
-- recoded} counts, plus up to 100 examples of each.
create function public.import_price_list(
  p_supplier_id uuid,
  p_items jsonb,
  p_currency text,
  p_list_date date,
  p_source_file text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set client_min_messages = warning
as $$
declare
  v_count integer;
  v_first boolean;
  v_summary jsonb;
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

  drop table if exists pg_temp.new_items, pg_temp.old_items, pg_temp.recoded, pg_temp.pairs;

  create temp table new_items on commit drop as
  select distinct on (sku) sku, order_code, name, section, url, price
  from (
    select
      ord,
      trim(x ->> 'sku') as sku,
      coalesce(nullif(trim(x ->> 'order_code'), ''), trim(x ->> 'sku')) as order_code,
      trim(x ->> 'name') as name,
      nullif(trim(x ->> 'section'), '') as section,
      case when x ->> 'url' ~ '^https?://' then x ->> 'url' end as url,
      (x ->> 'price')::numeric(10, 2) as price
    from jsonb_array_elements(p_items) with ordinality as t(x, ord)
  ) rows
  where sku <> '' and name <> '' and price >= 0
  order by sku, ord desc;

  create temp table old_items on commit drop as
  select id, sku, order_code, name, unit_price, currency
  from public.price_list_items
  where supplier_id = p_supplier_id;
  v_first := not exists (select 1 from pg_temp.old_items);

  -- Same printed code and name, new SKU.
  create temp table recoded on commit drop as
  select o.id, o.sku as old_sku, n.sku as new_sku
  from pg_temp.old_items o
  join pg_temp.new_items n on n.order_code = o.order_code and n.name = o.name
  where not exists (select 1 from pg_temp.new_items n2 where n2.sku = o.sku)
    and not exists (select 1 from pg_temp.old_items o2 where o2.sku = n.sku);

  -- Old and new versions of each product that is in both lists.
  create temp table pairs on commit drop as
  select o.sku as old_sku, n.sku, o.name as old_name, n.name,
         o.unit_price as old_price, o.currency as old_currency, n.price
  from pg_temp.old_items o
  join pg_temp.new_items n
    on n.sku = coalesce((select r.new_sku from pg_temp.recoded r where r.id = o.id), o.sku);

  select jsonb_build_object(
    'items', (select count(*) from pg_temp.new_items),
    'first', v_first,
    'added', (select count(*) from pg_temp.new_items n where not exists (select 1 from pg_temp.pairs p where p.sku = n.sku)),
    'removed', (select count(*) from pg_temp.old_items o where not exists (select 1 from pg_temp.pairs p where p.old_sku = o.sku)),
    'price_changed', (select count(*) from pg_temp.pairs where price <> old_price or old_currency <> upper(p_currency)),
    'renamed', (select count(*) from pg_temp.pairs where name <> old_name),
    'recoded', (select count(*) from pg_temp.recoded),
    'examples', case when v_first then '{}'::jsonb else jsonb_build_object(
      'added', coalesce((select jsonb_agg(jsonb_build_object('sku', sku, 'name', name, 'price', price)) from (
        select n.sku, n.name, n.price from pg_temp.new_items n
        where not exists (select 1 from pg_temp.pairs p where p.sku = n.sku) order by n.sku limit 100) a), '[]'),
      'removed', coalesce((select jsonb_agg(jsonb_build_object('sku', sku, 'name', name, 'price', unit_price)) from (
        select o.sku, o.name, o.unit_price from pg_temp.old_items o
        where not exists (select 1 from pg_temp.pairs p where p.old_sku = o.sku) order by o.sku limit 100) r), '[]'),
      'price_changed', coalesce((select jsonb_agg(jsonb_build_object('sku', sku, 'name', name, 'from', old_price, 'to', price)) from (
        select sku, name, old_price, price from pg_temp.pairs
        where price <> old_price or old_currency <> upper(p_currency) order by sku limit 100) c), '[]'),
      'renamed', coalesce((select jsonb_agg(jsonb_build_object('sku', sku, 'from', old_name, 'to', name)) from (
        select sku, old_name, name from pg_temp.pairs where name <> old_name order by sku limit 100) m), '[]'),
      'recoded', coalesce((select jsonb_agg(jsonb_build_object('from', old_sku, 'to', new_sku)) from (
        select old_sku, new_sku from pg_temp.recoded order by new_sku limit 100) k), '[]')
    ) end,
    'currency', upper(p_currency),
    'list_date', p_list_date,
    'file', p_source_file
  ) into v_summary;

  -- Recoded rows keep their id under the new SKU.
  update public.price_list_items p
  set sku = r.new_sku
  from pg_temp.recoded r
  where p.id = r.id;

  insert into public.price_list_items as p
    (supplier_id, sku, order_code, name, section, url, unit_price, currency, list_date, source_file, imported_at)
  select p_supplier_id, sku, order_code, name, section, url, price, upper(p_currency), p_list_date, p_source_file, now()
  from pg_temp.new_items
  on conflict (supplier_id, sku) do update set
    order_code = excluded.order_code,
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

  perform public.log_event('price_list.imported', 'suppliers', p_supplier_id, v_summary);
  return v_summary;
end;
$$;
revoke all on function public.import_price_list(uuid, jsonb, text, date, text) from public;
grant execute on function public.import_price_list(uuid, jsonb, text, date, text) to authenticated;
