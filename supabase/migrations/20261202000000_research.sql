-- Research agent support: progress and outcome on requests, and the text
-- the agent saw on each listing page (a text snapshot, until screenshots).

alter table public.requests
  add column research_started_at timestamptz,
  add column research_finished_at timestamptz,
  add column research_summary text,
  add column research_error text;

alter table public.listings
  add column region public.supplier_region,
  add column evidence text;

comment on column public.listings.evidence is
  'What the listing page said when the agent read it: price, stock, delivery. Kept as proof of why it was recommended.';
comment on column public.requests.research_summary is
  'The agent''s short note on the search, e.g. why it went beyond the starred suppliers.';

-- Record server-key writes as the agent. The service-role key is only used by
-- the research agent for table writes, so a write with no signed-in user and
-- the service role is the agent; anything else without a user is "system".
create or replace function public.log_event(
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
  v_jwt_role text := coalesce(
    nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role', '');
begin
  v_kind := coalesce(
    nullif(current_setting('app.actor_kind', true), '')::public.actor_kind,
    case
      when v_actor is not null then 'person'
      when v_jwt_role = 'service_role' then 'agent'
      else 'system'
    end::public.actor_kind
  );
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
