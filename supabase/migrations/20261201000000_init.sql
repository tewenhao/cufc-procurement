-- CUFC procurement system: initial schema
-- Tables, roles, row-level security, request workflow rules and the
-- append-only, hash-chained audit log.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------

create type public.user_role as enum ('armourer', 'treasurer', 'member');
create type public.supplier_region as enum ('UK', 'EU', 'China', 'Other');
create type public.supplier_source as enum ('manual', 'purchase', 'research');
create type public.request_kind as enum ('request', 'suggestion');
create type public.request_status as enum (
  'suggested',          -- member idea, waiting for armourer triage
  'researching',        -- agent is searching
  'shortlisted',        -- options ready to pick from
  'awaiting_approval',  -- option picked, waiting for the treasurer
  'approved',
  'declined',           -- armourer declined a suggestion
  'rejected',           -- treasurer rejected the purchase
  'cancelled'
);
create type public.payment_status as enum ('unpaid', 'paid', 'reimbursed');
create type public.delivery_status as enum ('not_ordered', 'ordered', 'received');
create type public.actor_kind as enum ('person', 'agent', 'system');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role public.user_role not null default 'member',
  -- Name printed on deliveries when this person places an order.
  delivery_name text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  website text,
  contact_email text,
  region public.supplier_region,
  categories text[] not null default '{}',
  bulk_terms text,
  delivery_notes text,
  notes text,
  is_favourite boolean not null default false,
  added_via public.supplier_source not null default 'manual',
  archived boolean not null default false,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index suppliers_name_key on public.suppliers (lower(name));

create table public.terms (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  starts_on date not null,
  ends_on date not null,
  check (ends_on > starts_on)
);

create table public.requests (
  id uuid primary key default gen_random_uuid(),
  kind public.request_kind not null,
  requester_id uuid not null references public.profiles (id),
  item text not null check (length(trim(item)) > 0),
  specs text,
  quantity integer not null default 1 check (quantity > 0),
  budget_gbp numeric(10, 2) check (budget_gbp is null or budget_gbp >= 0),
  needed_by date,
  preferred_supplier_ids uuid[] not null default '{}',
  blocked_supplier_ids uuid[] not null default '{}',
  status public.request_status not null,
  status_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index requests_status_idx on public.requests (status);

-- Options found by the agent (or added by an armourer). Write-once.
create table public.listings (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  supplier_id uuid references public.suppliers (id),
  supplier_name text not null,
  title text not null,
  url text,
  currency char(3) not null default 'GBP',
  unit_price numeric(10, 2) not null check (unit_price >= 0),
  shipping_gbp numeric(10, 2) not null default 0,
  tax_estimate_gbp numeric(10, 2) not null default 0,
  landed_unit_gbp numeric(10, 2) not null check (landed_unit_gbp >= 0),
  in_stock boolean,
  delivery_estimate text,
  snapshot_path text,
  match_score numeric(5, 2) check (match_score between 0 and 100),
  reason text not null,
  model_version text,
  found_at timestamptz not null default now()
);
create index listings_request_idx on public.listings (request_id);

-- Bulk enquiry drafts. The armourer sends them from their own email.
create table public.enquiries (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  supplier_id uuid not null references public.suppliers (id),
  drafted_by uuid references public.profiles (id),
  subject text not null,
  body text not null,
  sent_at timestamptz,
  reply_summary text,
  created_at timestamptz not null default now()
);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests (id) on delete cascade,
  listing_id uuid not null references public.listings (id),
  quantity integer not null check (quantity > 0),
  submitted_by uuid not null references public.profiles (id),
  submitted_at timestamptz not null default now(),
  approved_by uuid references public.profiles (id),
  approved_at timestamptz,
  payer_id uuid references public.profiles (id),
  amount_paid_gbp numeric(10, 2) check (amount_paid_gbp is null or amount_paid_gbp >= 0),
  receipt_path text,
  paid_at timestamptz,
  payment_status public.payment_status not null default 'unpaid',
  reimbursed_by uuid references public.profiles (id),
  reimbursed_at timestamptz,
  delivery_status public.delivery_status not null default 'not_ordered',
  received_by uuid references public.profiles (id),
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  occurred_at timestamptz not null default clock_timestamp(),
  actor_id uuid,
  actor_kind public.actor_kind not null,
  event_type text not null,
  entity_table text not null,
  entity_id uuid,
  details jsonb not null default '{}',
  prev_hash text,
  hash text not null
);
create index audit_events_entity_idx on public.audit_events (entity_table, entity_id);

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

-- Role of the signed-in user, or null for server/agent calls.
create function public.my_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.profiles where id = auth.uid()
$$;

create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger suppliers_touch before update on public.suppliers
  for each row execute function public.touch_updated_at();
create trigger requests_touch before update on public.requests
  for each row execute function public.touch_updated_at();
create trigger orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();

-- New sign-ins get a member profile. Armourers promote people in the app.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(nullif(new.raw_user_meta_data ->> 'full_name', ''), split_part(new.email, '@', 1))
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Audit log: append-only and hash-chained
-- ---------------------------------------------------------------------------

create function public.audit_hash(
  p_prev_hash text,
  p_occurred_at timestamptz,
  p_actor_id uuid,
  p_actor_kind public.actor_kind,
  p_event_type text,
  p_entity_table text,
  p_entity_id uuid,
  p_details jsonb
)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(
    sha256(convert_to(concat_ws('|',
      coalesce(p_prev_hash, ''),
      to_char(p_occurred_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US'),
      coalesce(p_actor_id::text, ''),
      p_actor_kind::text,
      p_event_type,
      p_entity_table,
      coalesce(p_entity_id::text, ''),
      p_details::text
    ), 'UTF8')),
    'hex'
  )
$$;

-- The only way rows enter the audit log.
create function public.log_event(
  p_event_type text,
  p_entity_table text,
  p_entity_id uuid,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev text;
  v_at timestamptz := clock_timestamp();
  v_actor uuid := auth.uid();
  v_kind public.actor_kind;
begin
  v_kind := coalesce(
    nullif(current_setting('app.actor_kind', true), '')::public.actor_kind,
    case when v_actor is null then 'system' else 'person' end::public.actor_kind
  );
  -- Serialise writers so the chain never forks.
  perform pg_advisory_xact_lock(hashtext('public.audit_events'));
  select hash into v_prev from public.audit_events order by id desc limit 1;
  insert into public.audit_events
    (occurred_at, actor_id, actor_kind, event_type, entity_table, entity_id, details, prev_hash, hash)
  values (
    v_at, v_actor, v_kind, p_event_type, p_entity_table, p_entity_id, p_details, v_prev,
    public.audit_hash(v_prev, v_at, v_actor, v_kind, p_event_type, p_entity_table, p_entity_id, p_details)
  );
end;
$$;
revoke all on function public.log_event(text, text, uuid, jsonb) from public;

-- Generic row trigger: records inserts, deletes and the changed fields of updates.
create function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
  v_changes jsonb := '{}';
  v_key text;
  v_event text;
begin
  if tg_op = 'INSERT' then
    v_new := to_jsonb(new) - 'updated_at';
    perform public.log_event(tg_table_name || '.created', tg_table_name, (v_new ->> 'id')::uuid, jsonb_build_object('row', v_new));
    return new;
  elsif tg_op = 'DELETE' then
    v_old := to_jsonb(old);
    perform public.log_event(tg_table_name || '.deleted', tg_table_name, (v_old ->> 'id')::uuid, jsonb_build_object('row', v_old));
    return old;
  end if;

  v_old := to_jsonb(old) - 'updated_at';
  v_new := to_jsonb(new) - 'updated_at';
  for v_key in select jsonb_object_keys(v_new) loop
    if v_new -> v_key is distinct from v_old -> v_key then
      v_changes := v_changes || jsonb_build_object(v_key, jsonb_build_object('from', v_old -> v_key, 'to', v_new -> v_key));
    end if;
  end loop;
  if v_changes = '{}' then
    return new;
  end if;

  v_event := tg_table_name || '.updated';
  if v_changes ? 'status' then
    v_event := tg_table_name || '.status.' || (v_new ->> 'status');
  end if;
  perform public.log_event(v_event, tg_table_name, (v_new ->> 'id')::uuid, jsonb_build_object('changes', v_changes));
  return new;
end;
$$;

create trigger audit_profiles after insert or update or delete on public.profiles
  for each row execute function public.audit_row();
create trigger audit_suppliers after insert or update or delete on public.suppliers
  for each row execute function public.audit_row();
create trigger audit_terms after insert or update or delete on public.terms
  for each row execute function public.audit_row();
create trigger audit_requests after insert or update or delete on public.requests
  for each row execute function public.audit_row();
create trigger audit_listings after insert or update or delete on public.listings
  for each row execute function public.audit_row();
create trigger audit_enquiries after insert or update or delete on public.enquiries
  for each row execute function public.audit_row();
create trigger audit_orders after insert or update or delete on public.orders
  for each row execute function public.audit_row();

-- Nobody, including the table owner, may change or remove audit rows.
create function public.forbid_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception '% is append-only', tg_table_name using errcode = '42501';
end;
$$;

create trigger audit_events_no_update before update or delete on public.audit_events
  for each row execute function public.forbid_change();
create trigger audit_events_no_truncate before truncate on public.audit_events
  for each statement execute function public.forbid_change();

-- Listings are a record of what was seen at the time; they never change.
create trigger listings_no_update before update on public.listings
  for each row execute function public.forbid_change();

-- Returns the id of the first row whose hash does not match, or null if intact.
create function public.verify_audit_chain()
returns bigint
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
  v_prev text := null;
begin
  for r in select * from public.audit_events order by id loop
    if r.prev_hash is distinct from v_prev
       or r.hash <> public.audit_hash(r.prev_hash, r.occurred_at, r.actor_id, r.actor_kind,
                                      r.event_type, r.entity_table, r.entity_id, r.details) then
      return r.id;
    end if;
    v_prev := r.hash;
  end loop;
  return null;
end;
$$;
revoke all on function public.verify_audit_chain() from public;
grant execute on function public.verify_audit_chain() to authenticated;

-- ---------------------------------------------------------------------------
-- Workflow rules
-- ---------------------------------------------------------------------------

-- Only armourers and the treasurer may change roles.
create function public.guard_profile_update()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
     and new.role is distinct from old.role
     and public.my_role() not in ('armourer', 'treasurer') then
    raise exception 'Only armourers or the treasurer can change roles' using errcode = '42501';
  end if;
  if new.email is distinct from old.email and auth.uid() is not null then
    raise exception 'Email is managed by sign-in' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile_update();

-- New requests: members can only suggest; armourers raise requests.
create function public.guard_request_insert()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role public.user_role := public.my_role();
begin
  if auth.uid() is null then
    raise exception 'Requests are raised by people, not the server' using errcode = '42501';
  end if;
  new.requester_id := auth.uid();
  if v_role = 'armourer' then
    new.kind := 'request';
    new.status := 'researching';
  else
    new.kind := 'suggestion';
    new.status := 'suggested';
  end if;
  return new;
end;
$$;

create trigger requests_guard_insert before insert on public.requests
  for each row execute function public.guard_request_insert();

-- Status changes follow the flow in the spec. Only the treasurer approves or rejects.
create function public.guard_request_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role public.user_role := public.my_role();
  v_from public.request_status := old.status;
  v_to public.request_status := new.status;
  v_ok boolean := false;
begin
  if new.requester_id is distinct from old.requester_id or new.kind is distinct from old.kind then
    raise exception 'Requester and kind cannot change' using errcode = '42501';
  end if;

  if v_from = v_to then
    -- Detail edits: armourers while the request is still open.
    if auth.uid() is not null
       and not (v_role = 'armourer' and v_from in ('suggested', 'researching', 'shortlisted')) then
      raise exception 'This request can no longer be edited' using errcode = '42501';
    end if;
    return new;
  end if;

  if auth.uid() is null then
    -- Server and agent: may only report research results.
    v_ok := (v_from = 'researching' and v_to = 'shortlisted');
  elsif v_role = 'treasurer' then
    v_ok := (v_from = 'awaiting_approval' and v_to in ('approved', 'rejected'))
         or (v_from = 'approved' and v_to = 'cancelled');
  elsif v_role = 'armourer' then
    v_ok := (v_from = 'suggested' and v_to in ('researching', 'declined', 'cancelled'))
         or (v_from = 'researching' and v_to in ('shortlisted', 'cancelled'))
         or (v_from = 'shortlisted' and v_to in ('researching', 'awaiting_approval', 'cancelled'))
         or (v_from = 'awaiting_approval' and v_to in ('shortlisted', 'cancelled'))
         or (v_from = 'approved' and v_to = 'cancelled');
  else
    -- Members can withdraw their own suggestion.
    v_ok := (v_from = 'suggested' and v_to = 'cancelled' and old.requester_id = auth.uid());
  end if;

  if not v_ok then
    raise exception 'Cannot move a request from % to %', v_from, v_to using errcode = '42501';
  end if;

  if v_to = 'awaiting_approval'
     and not exists (select 1 from public.orders o where o.request_id = new.id) then
    raise exception 'Pick an option before sending for approval' using errcode = '23514';
  end if;

  -- Stamp the approval on the order.
  if v_to = 'approved' then
    update public.orders
       set approved_by = auth.uid(), approved_at = now()
     where request_id = new.id;
  end if;
  return new;
end;
$$;

create trigger requests_guard_update before update on public.requests
  for each row execute function public.guard_request_update();

-- Orders: payment only after approval; reimbursement only by the treasurer.
create function public.guard_order_update()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_role public.user_role := public.my_role();
  v_status public.request_status;
begin
  select status into v_status from public.requests where id = new.request_id;

  if new.request_id is distinct from old.request_id then
    raise exception 'An order cannot move to another request' using errcode = '42501';
  end if;

  if (new.approved_by is distinct from old.approved_by or new.approved_at is distinct from old.approved_at)
     and pg_trigger_depth() < 2 then
    raise exception 'Approval is recorded by approving the request' using errcode = '42501';
  end if;

  if (new.listing_id is distinct from old.listing_id or new.quantity is distinct from old.quantity)
     and v_status not in ('shortlisted', 'awaiting_approval') then
    raise exception 'The chosen option is locked once approved' using errcode = '42501';
  end if;

  if new.payment_status is distinct from old.payment_status
     or new.delivery_status is distinct from old.delivery_status then
    if v_status <> 'approved' then
      raise exception 'Payment and delivery can only be recorded after approval' using errcode = '42501';
    end if;
  end if;

  if new.payment_status = 'paid' and old.payment_status = 'unpaid' then
    if new.payer_id is null or new.amount_paid_gbp is null or new.receipt_path is null then
      raise exception 'Record who paid, the amount and the receipt' using errcode = '23514';
    end if;
    new.paid_at := coalesce(new.paid_at, now());
  end if;

  if new.payment_status = 'reimbursed' and old.payment_status is distinct from 'reimbursed' then
    if auth.uid() is not null and v_role <> 'treasurer' then
      raise exception 'Only the treasurer can mark a reimbursement' using errcode = '42501';
    end if;
    if old.payment_status <> 'paid' then
      raise exception 'Record the payment first' using errcode = '23514';
    end if;
    new.reimbursed_by := auth.uid();
    new.reimbursed_at := now();
  end if;

  if new.delivery_status = 'received' and old.delivery_status is distinct from 'received' then
    new.received_by := auth.uid();
    new.received_at := now();
  end if;

  return new;
end;
$$;

create trigger orders_guard_update before update on public.orders
  for each row execute function public.guard_order_update();

-- ---------------------------------------------------------------------------
-- Spend per term (no fixed budget; the treasurer decides case by case)
-- ---------------------------------------------------------------------------

create view public.term_spend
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
  on o.paid_at::date between t.starts_on and t.ends_on
group by t.id;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.suppliers enable row level security;
alter table public.terms enable row level security;
alter table public.requests enable row level security;
alter table public.listings enable row level security;
alter table public.enquiries enable row level security;
alter table public.orders enable row level security;
alter table public.audit_events enable row level security;

-- Profiles
create policy "Signed-in users can see the club list" on public.profiles
  for select to authenticated using (true);
create policy "People edit themselves; officers edit anyone" on public.profiles
  for update to authenticated
  using (id = auth.uid() or public.my_role() in ('armourer', 'treasurer'))
  with check (id = auth.uid() or public.my_role() in ('armourer', 'treasurer'));

-- Push subscriptions
create policy "Own push subscriptions" on public.push_subscriptions
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- Suppliers
create policy "Everyone signed in can see suppliers" on public.suppliers
  for select to authenticated using (true);
create policy "Armourers add suppliers" on public.suppliers
  for insert to authenticated with check (public.my_role() = 'armourer');
create policy "Armourers edit suppliers" on public.suppliers
  for update to authenticated
  using (public.my_role() = 'armourer')
  with check (public.my_role() = 'armourer');

-- Terms
create policy "Everyone signed in can see terms" on public.terms
  for select to authenticated using (true);
create policy "Officers manage terms" on public.terms
  for all to authenticated
  using (public.my_role() in ('armourer', 'treasurer'))
  with check (public.my_role() in ('armourer', 'treasurer'));

-- Requests
create policy "Officers see all requests; members see theirs and approved ones" on public.requests
  for select to authenticated
  using (
    public.my_role() in ('armourer', 'treasurer')
    or requester_id = auth.uid()
    or status = 'approved'
  );
create policy "Anyone signed in can raise a request or suggestion" on public.requests
  for insert to authenticated with check (requester_id = auth.uid());
create policy "Officers and requesters update requests" on public.requests
  for update to authenticated
  using (public.my_role() in ('armourer', 'treasurer') or requester_id = auth.uid())
  with check (public.my_role() in ('armourer', 'treasurer') or requester_id = auth.uid());

-- Listings
create policy "Listings follow their request" on public.listings
  for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
create policy "Armourers add listings by hand" on public.listings
  for insert to authenticated with check (public.my_role() = 'armourer');

-- Enquiries
create policy "Officers see enquiries" on public.enquiries
  for select to authenticated using (public.my_role() in ('armourer', 'treasurer'));
create policy "Armourers manage enquiries" on public.enquiries
  for insert to authenticated with check (public.my_role() = 'armourer');
create policy "Armourers update enquiries" on public.enquiries
  for update to authenticated
  using (public.my_role() = 'armourer')
  with check (public.my_role() = 'armourer');

-- Orders
create policy "Orders follow their request" on public.orders
  for select to authenticated
  using (exists (select 1 from public.requests r where r.id = request_id));
create policy "Armourers pick an option" on public.orders
  for insert to authenticated
  with check (public.my_role() = 'armourer' and submitted_by = auth.uid());
create policy "Officers update orders" on public.orders
  for update to authenticated
  using (public.my_role() in ('armourer', 'treasurer'))
  with check (public.my_role() in ('armourer', 'treasurer'));

-- Audit log: officers read; nobody writes directly.
create policy "Officers read the audit log" on public.audit_events
  for select to authenticated using (public.my_role() in ('armourer', 'treasurer'));

revoke insert, update, delete, truncate on public.audit_events from anon, authenticated;
revoke update, delete, truncate on public.listings from anon, authenticated;
revoke delete on public.requests, public.orders, public.suppliers, public.profiles from anon, authenticated;
