-- After the treasurer rejects a purchase, an armourer can change the choice
-- and send it again, search again, or cancel. Before this, rejected was a
-- dead end and the request had to be made again from scratch.

create or replace function public.guard_request_update()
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
         or (v_from = 'rejected' and v_to in ('shortlisted', 'researching', 'cancelled'))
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
