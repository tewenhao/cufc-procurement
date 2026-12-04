-- Spend tracker (v1 item 7b).

-- Terms can't overlap, or a purchase would count towards two.
create function public.guard_term_overlap()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.terms t
    where t.id <> new.id and t.starts_on <= new.ends_on and new.starts_on <= t.ends_on
  ) then
    raise exception 'Terms can''t overlap';
  end if;
  return new;
end;
$$;

create trigger terms_no_overlap before insert or update on public.terms
  for each row execute function public.guard_term_overlap();

-- Count a purchase in the term of its UK date, not its UTC date.
create or replace view public.term_spend
with (security_invoker = true)
as
select
  t.id as term_id,
  t.name,
  t.starts_on,
  t.ends_on,
  coalesce(sum(o.amount_paid_gbp) filter (where o.payment_status in ('paid', 'reimbursed')), 0) as spent_gbp,
  count(o.id) filter (where o.payment_status in ('paid', 'reimbursed')) as orders_paid
from public.terms t
left join public.orders o
  on (o.paid_at at time zone 'Europe/London')::date between t.starts_on and t.ends_on
group by t.id;

-- This academic year, back to back so vacation purchases count towards
-- the term before. Officers can change the dates in the app.
insert into public.terms (name, starts_on, ends_on) values
  ('Michaelmas 2026', '2026-09-01', '2026-12-31'),
  ('Lent 2027', '2027-01-01', '2027-03-31'),
  ('Easter 2027', '2027-04-01', '2027-08-31')
on conflict (name) do nothing;
