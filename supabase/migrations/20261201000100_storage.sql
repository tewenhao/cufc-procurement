-- Private file buckets: receipts (uploaded by payers) and listing snapshots
-- (saved by the research agent). Files are read through signed URLs.

insert into storage.buckets (id, name, public)
values
  ('receipts', 'receipts', false),
  ('snapshots', 'snapshots', false)
on conflict (id) do nothing;

create policy "Officers read receipts" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and public.my_role() in ('armourer', 'treasurer'));

create policy "Armourers upload receipts" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and public.my_role() = 'armourer');

create policy "Officers read snapshots" on storage.objects
  for select to authenticated
  using (bucket_id = 'snapshots' and public.my_role() in ('armourer', 'treasurer'));
