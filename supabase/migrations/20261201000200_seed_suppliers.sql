-- The club's existing suppliers. Both start as favourites; armourers can
-- unstar them in the app.

insert into public.suppliers (name, website, notes, is_favourite, added_via, categories)
values
  ('UNIC', null, 'Termly bulk buy, open to the whole club.', true, 'purchase', '{}'),
  ('STM Fencing', 'https://stm-fencing.com/en/', null, true, 'purchase', '{}')
on conflict do nothing;
