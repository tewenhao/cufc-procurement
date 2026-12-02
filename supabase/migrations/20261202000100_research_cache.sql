-- Cost controls for research: reuse recent results for the same search,
-- record usage per run, and keep where reused options came from.

-- Normalised search text: lower case, punctuation removed, words sorted and
-- de-duplicated, so "Foil blades, size 5" and "size 5 foil blades" match.
create function public.search_key(p_item text, p_specs text)
returns text
language sql
immutable
set search_path = ''
as $$
  select array_to_string(array(
    select distinct w
    from unnest(string_to_array(
      trim(regexp_replace(lower(coalesce(p_item, '') || ' ' || coalesce(p_specs, '')), '[^a-z0-9]+', ' ', 'g')),
      ' ')) as w
    where w <> ''
    order by w
  ), ' ')
$$;

alter table public.requests
  add column search_key text generated always as (public.search_key(item, specs)) stored,
  add column research_cached boolean not null default false,
  add column research_reused_from uuid references public.requests (id),
  add column research_usage jsonb;

create index requests_search_key_idx on public.requests (search_key, research_finished_at desc);

comment on column public.requests.research_cached is
  'True when the shortlist was copied from a recent identical search instead of a new web search.';
comment on column public.requests.research_usage is
  'Tokens and web searches used by the research run, for keeping an eye on cost.';

alter table public.listings
  add column seen_at timestamptz not null default now(),
  add column source_listing_id uuid references public.listings (id);

comment on column public.listings.seen_at is
  'When the agent actually read this listing. For reused options, the original read time.';
comment on column public.listings.source_listing_id is
  'For reused options, the listing they were copied from.';
