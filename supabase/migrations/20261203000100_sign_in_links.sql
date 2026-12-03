-- One-time sign-in links an armourer or the treasurer can share (e.g. on
-- WhatsApp) instead of a sign-in email. Supabase's built-in email sends only
-- 2 emails an hour. The app creates the link with the service role; this
-- function decides whether the caller may, and logs it.
--
-- A link lets its holder act as that person, so only a treasurer can create
-- one for a treasurer: otherwise an armourer could approve their own
-- purchases.

create function public.authorise_sign_in_link(p_target uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_role public.user_role := public.my_role();
  v_target public.profiles;
begin
  if v_role is null or v_role not in ('armourer', 'treasurer') then
    raise exception 'Only armourers or the treasurer can create sign-in links' using errcode = '42501';
  end if;

  select * into v_target from public.profiles where id = p_target;
  if not found then
    raise exception 'Person not found' using errcode = '23503';
  end if;
  if v_target.id = auth.uid() then
    raise exception 'You are already signed in' using errcode = '22023';
  end if;
  if v_target.role = 'treasurer' and v_role <> 'treasurer' then
    raise exception 'Only the treasurer can create a sign-in link for a treasurer' using errcode = '42501';
  end if;

  perform public.log_event(
    'auth.sign_in_link_created',
    'profiles',
    v_target.id,
    jsonb_build_object('for', v_target.full_name, 'role', v_target.role)
  );
  return v_target.email;
end;
$$;
revoke all on function public.authorise_sign_in_link(uuid) from public;
grant execute on function public.authorise_sign_in_link(uuid) to authenticated;
