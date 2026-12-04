-- Workflow and audit tests. Run with scripts/test-db.sh against a throwaway database.
\set ON_ERROR_STOP 1
-- people
insert into auth.users (id, email, raw_user_meta_data) values
 ('00000000-0000-0000-0000-0000000000e1','enhao@example.com','{"full_name":"En Hao Tew"}'),
 ('00000000-0000-0000-0000-0000000000a1','ali@example.com','{}'),
 ('00000000-0000-0000-0000-0000000000b1','rudi@example.com','{}');
update profiles set role='armourer', delivery_name='En Hao Tew' where email='enhao@example.com';
update profiles set role='treasurer' where email='ali@example.com';
select email, full_name, role from profiles order by email;

create function pg_temp.act(p_uid text, p_sql text, p_expect_fail boolean default false) returns text language plpgsql as $$
declare r text;
begin
  begin
    perform set_config('request.jwt.claim.sub', p_uid, true);
    if p_uid = '' then execute 'set local role service_role'; else execute 'set local role authenticated'; end if;
    execute p_sql;
    execute 'reset role';
    perform set_config('request.jwt.claim.sub', '', true);
    r := case when p_expect_fail then 'UNEXPECTED SUCCESS' else 'ok' end;
    if p_expect_fail then raise exception 'unexpected: %', p_sql; end if;
    return r;
  exception when others then
    if p_expect_fail and sqlerrm not like 'unexpected:%' then
      return 'blocked as expected: ' || sqlerrm;
    end if;
    raise;
  end;
end $$;
\set E '00000000-0000-0000-0000-0000000000e1'
\set A '00000000-0000-0000-0000-0000000000a1'
\set R '00000000-0000-0000-0000-0000000000b1'

select pg_temp.act(:'R', $$update profiles set role='armourer' where email='rudi@example.com'$$, true) as rudi_self_promote;
select pg_temp.act(:'R', $$insert into suppliers(name) values ('Rudi Co')$$, true) as member_add_supplier;
select pg_temp.act(:'R', $$insert into requests(kind,status,requester_id,item,quantity) values ('request','approved','00000000-0000-0000-0000-0000000000b1','New masks',2)$$) as member_suggest;
select kind, status, item from requests;
select pg_temp.act(:'E', $$update requests set status='researching' where item='New masks'$$) as armourer_accepts;
select pg_temp.act(:'E', $$update requests set status='shortlisted' where item='New masks'$$) as armourer_shortlists;
select pg_temp.act(:'E', $$insert into listings(request_id, supplier_id, supplier_name, title, unit_price, landed_unit_gbp, reason) select r.id, s.id, s.name, 'FIE mask', 120, 126, 'Matches size and FIE rating' from requests r, suppliers s where s.name='STM Fencing'$$) as armourer_adds_listing;
select pg_temp.act(:'E', $$update listings set unit_price=1$$, true) as listing_edit;
select pg_temp.act(:'E', $$update requests set status='awaiting_approval'$$, true) as approval_without_order;
select pg_temp.act(:'E', $$insert into orders(request_id, listing_id, quantity, submitted_by) select r.id, l.id, 2, '00000000-0000-0000-0000-0000000000e1' from requests r join listings l on l.request_id=r.id$$) as pick_option;
select pg_temp.act(:'E', $$update requests set status='awaiting_approval'$$) as send_for_approval;
select pg_temp.act(:'E', $$update requests set status='approved'$$, true) as armourer_self_approve;
select pg_temp.act(:'E', $$update orders set approved_by='00000000-0000-0000-0000-0000000000e1'$$, true) as forge_approval;
select pg_temp.act('', $$update requests set status='approved'$$, true) as server_approve;
select pg_temp.act(:'E', $$update orders set payment_status='paid', payer_id='00000000-0000-0000-0000-0000000000e1', amount_paid_gbp=252, receipt_path='r.pdf'$$, true) as pay_before_approval;
-- rejection is not a dead end: an armourer revises and sends again
select pg_temp.act(:'A', $$update requests set status='rejected', status_note='Too expensive'$$) as treasurer_rejects;
select pg_temp.act(:'A', $$update requests set status='shortlisted'$$, true) as treasurer_cannot_revise;
select pg_temp.act(:'R', $$update requests set status='shortlisted'$$, true) as member_cannot_revise;
select pg_temp.act(:'E', $$update requests set status='shortlisted'$$) as armourer_revises_rejected;
select pg_temp.act(:'E', $$update requests set status='awaiting_approval', status_note=null$$) as armourer_resends;
select pg_temp.act(:'A', $$update requests set status='approved'$$) as treasurer_approves;
select approved_by = :'A'::uuid as stamped_by_ali, approved_at is not null as stamped_time from orders;
select pg_temp.act(:'E', $$update orders set listing_id=listing_id, quantity=5$$, true) as change_qty_after_approval;
select pg_temp.act(:'E', $$update orders set payment_status='paid', payer_id='00000000-0000-0000-0000-0000000000e1', amount_paid_gbp=252$$, true) as pay_without_receipt;
select pg_temp.act(:'E', $$update orders set payment_status='paid', payer_id='00000000-0000-0000-0000-0000000000e1', amount_paid_gbp=252, receipt_path='receipts/x.pdf'$$) as pay_with_receipt;
select pg_temp.act(:'E', $$update orders set payment_status='reimbursed'$$, true) as armourer_reimburses;
select pg_temp.act(:'A', $$update orders set payment_status='reimbursed'$$) as treasurer_reimburses;
select pg_temp.act(:'E', $$update orders set delivery_status='received'$$) as received;
select payment_status, reimbursed_by = :'A'::uuid as reimb_by_ali, delivery_status, received_by = :'E'::uuid as recv_by_enhao from orders;
-- a repaid payment is final; received stays with whoever marked it
select pg_temp.act(:'E', $$update orders set amount_paid_gbp=1$$, true) as reimbursed_amount_locked;
select pg_temp.act(:'A', $$update orders set receipt_path='receipts/other.pdf'$$, true) as reimbursed_receipt_locked;
select pg_temp.act(:'A', $$update orders set payment_status='paid'$$, true) as reimbursed_not_undone;
select pg_temp.act(:'A', $$update orders set delivery_status='received'$$) as received_again_is_noop;
select received_by = :'E'::uuid as still_received_by_enhao from orders;
select file_size_limit = 10485760 and 'application/pdf' = any(allowed_mime_types) as receipt_bucket_limits from storage.buckets where id = 'receipts';
select pg_temp.act(:'E', $$update requests set status='cancelled' where status='approved'$$, true) as paid_request_not_cancelled;

-- visibility
select pg_temp.act(:'R', $q$do $x$ begin if (select count(*) from audit_events) <> 0 then raise exception 'member sees audit'; end if; if (select count(*) from requests) <> 1 then raise exception 'member cannot see approved'; end if; end $x$$q$) as member_visibility;
select pg_temp.act(:'E', $$insert into audit_events(actor_kind,event_type,entity_table,hash) values ('person','fake','x','h')$$, true) as forge_audit;
select pg_temp.act(:'E', $q$do $x$ begin if (select count(*) from audit_events) = 0 then raise exception 'officer cannot read audit'; end if; end $x$$q$) as officer_reads_audit;

-- server/agent path
insert into auth.users (id,email) values ('00000000-0000-0000-0000-0000000000c1','sky@example.com');
update profiles set role='armourer' where email='sky@example.com';
select pg_temp.act('00000000-0000-0000-0000-0000000000c1', $$insert into requests(item) values ('Foil blades')$$) as sky_request;
select kind, status from requests where item='Foil blades';
select pg_temp.act('', $q$do $x$ begin perform set_config('app.actor_kind','agent',true); update requests set status='shortlisted' where item='Foil blades'; end $x$$q$) as agent_shortlists;
select pg_temp.act('', $$update requests set status='awaiting_approval' where item='Foil blades'$$, true) as agent_overreach;

-- audit integrity
select event_type, actor_kind from audit_events order by id;
select public.verify_audit_chain() as broken_at_before_tamper;
select pg_temp.act(:'E', $$update audit_events set details='{}'$$, true) as officer_edits_audit;
do $$ begin update audit_events set details='{}' where id=3; raise exception 'owner update allowed!'; exception when insufficient_privilege then raise notice 'owner update blocked: %', sqlerrm; end $$;
do $$ begin truncate audit_events; raise exception 'truncate allowed!'; exception when insufficient_privilege then raise notice 'truncate blocked'; end $$;
alter table audit_events disable trigger audit_events_no_update;
update audit_events set details = '{"tampered":true}' where id = 5;
alter table audit_events enable trigger audit_events_no_update;
select public.verify_audit_chain() as broken_at_after_tamper;
-- the migration's terms cover today; replace them with one test term
select count(*) = 3 as academic_year_terms_seeded from terms;
delete from terms;
insert into terms(name, starts_on, ends_on) values ('Test term', current_date - 10, current_date + 10);
select name, spent_gbp, orders_paid from term_spend;

-- research fields: the agent (no signed-in user) records progress, adds
-- listings with evidence, and moves the request to shortlisted.
select pg_temp.act('00000000-0000-0000-0000-0000000000c1', $$insert into requests(item, quantity) values ('Body wires', 4)$$) as sky_requests_wires;
select pg_temp.act('', $q$do $x$ begin
  perform set_config('app.actor_kind','agent',true);
  update requests set research_started_at = now() where item = 'Body wires';
  insert into listings(request_id, supplier_name, title, unit_price, landed_unit_gbp, reason, region, evidence, model_version)
    select id, 'Some Shop', 'Foil body wire', 12, 14.5, 'Foil, FIE-style plug', 'UK', 'Price £12.00, in stock', 'test-model' from requests where item = 'Body wires';
  update requests set status = 'shortlisted', research_finished_at = now(), research_summary = 'One option found' where item = 'Body wires';
end $x$$q$) as agent_records_research;
select status, research_summary, research_finished_at is not null as finished from requests where item = 'Body wires';
select pg_temp.act(:'R', $$update requests set research_error = 'x' where item = 'Body wires'$$) as member_edit_attempt;
select research_error is null as member_edit_had_no_effect from requests where item = 'Body wires';
select pg_temp.act(:'E', $$update requests set status = 'researching', research_started_at = now(), research_error = null where item = 'Body wires'$$) as armourer_reruns_research;
-- a service-role write with no user is logged as the agent
select pg_temp.act('', $q$do $x$ begin
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update requests set research_summary = 'Agent note' where item = 'Body wires';
end $x$$q$) as service_role_write;
select actor_kind from audit_events order by id desc limit 1;
select public.verify_audit_chain() = 5 as still_flags_the_entry_tampered_above;
-- search keys ignore case, punctuation, word order and repeats
select public.search_key('Foil blades, size 5', 'FIE') = public.search_key('fie size 5 foil BLADES blades', null) as search_key_matches;
select search_key from requests where item = 'Body wires';
-- price lists: only armourers import, one audit event per import, duplicates collapse
select pg_temp.act(:'R', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"A1","name":"Blade","price":10}]', 'EUR', '2026-09-04', 'x.xlsx')$$, true) as member_imports;
select pg_temp.act(:'E', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"UF-5015M","name":"Foil FIE Blade #5 Medium","section":"Foil FIE Blade","price":121.95},{"sku":"UF-6015M","name":"Foil non-Fie Blade #5 Medium","price":43.95},{"sku":"UF-6015M","name":"Foil non-Fie Blade #5 Medium v2","price":44}]', 'eur', '2026-09-04', 'Order Form EU Club.xlsx')$$) as armourer_imports;
select sku, name, unit_price, currency from price_list_items order by sku;
select event_type, details->>'items' as items from audit_events order by id desc limit 1;
select pg_temp.act(:'E', $$insert into price_list_items(supplier_id, sku, name, unit_price, currency) select id, 'X', 'Y', 1, 'EUR' from suppliers where name='UNIC'$$, true) as direct_insert_blocked;
-- the agent cites a price list row in a listing
select pg_temp.act('', $q$do $x$ begin
  perform set_config('app.actor_kind','agent',true);
  insert into listings(request_id, supplier_name, title, unit_price, landed_unit_gbp, reason, price_list_item_id)
    select r.id, 'UNIC', p.name, p.unit_price, 110, 'From the bulk-buy list', p.id
    from requests r, price_list_items p where r.item = 'Body wires' and p.sku = 'UF-5015M';
end $x$$q$) as agent_cites_price_list;
select pg_temp.act(:'E', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"Z","name":"Only one","price":1}]', 'EUR', null, 'y.xlsx')$$) as reimport_replaces;
-- comparing uploads: UF-2044 starts being reused for two jackets, a price
-- changes, a name changes, one product goes and one arrives
select pg_temp.act(:'E', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"UF-2044","name":"Jacket 800N","price":169.95},{"sku":"B1","name":"Blade","price":40},{"sku":"W1","name":"Wire","price":3},{"sku":"G1","name":"Glove","price":20},{"sku":"Z","name":"Only one","price":1}]', 'EUR', null, 'a.xlsx')$$) as upload_a;
create temp table before_ids as select sku, id from price_list_items;
select pg_temp.act(:'E', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"UF-2044-800N","order_code":"UF-2044","name":"Jacket 800N","price":169.95},{"sku":"UF-2044-350N","order_code":"UF-2044","name":"Jacket 350N","price":74.25},{"sku":"B1","name":"Blade","price":42.5},{"sku":"W1","name":"Body wire","price":3},{"sku":"M1","name":"Mask","price":90},{"sku":"Z","name":"Only one","price":1}]', 'EUR', null, 'b.xlsx')$$) as upload_b;
select details - 'examples' - 'currency' - 'list_date' - 'file' as summary from audit_events where event_type = 'price_list.imported' order by id desc limit 1;
select details -> 'examples' -> 'recoded' as recoded, details -> 'examples' -> 'price_changed' -> 0 ->> 'to' as new_blade_price from audit_events where event_type = 'price_list.imported' order by id desc limit 1;
select (select id from price_list_items where sku = 'UF-2044-800N') = (select id from before_ids where sku = 'UF-2044') as recoded_row_kept_its_id;
select string_agg(sku || '=' || order_code, ',' order by sku) as order_codes from price_list_items;
select pg_temp.act(:'E', $$select public.import_price_list((select id from suppliers where name='UNIC'), '[{"sku":"Z","name":"Only one","price":1}]', 'EUR', null, 'y.xlsx')$$) as reimport_again;
select count(*) = 1 as listing_kept_after_reimport from listings where reason = 'From the bulk-buy list' and price_list_item_id is not null;
select count(*) = 1 as old_rows_replaced from price_list_items;

-- sign-in links: officers only, never an armourer for a treasurer, logged
select pg_temp.act(:'R', $$select public.authorise_sign_in_link('00000000-0000-0000-0000-0000000000e1')$$, true) as member_link_blocked;
select pg_temp.act(:'E', $$select public.authorise_sign_in_link('00000000-0000-0000-0000-0000000000a1')$$, true) as armourer_link_for_treasurer_blocked;
select pg_temp.act(:'E', $$select public.authorise_sign_in_link('00000000-0000-0000-0000-0000000000e1')$$, true) as link_for_self_blocked;
select pg_temp.act(:'E', $$select public.authorise_sign_in_link('00000000-0000-0000-0000-0000000000b1')$$) as armourer_link_for_member;
select pg_temp.act(:'A', $$select public.authorise_sign_in_link('00000000-0000-0000-0000-0000000000e1')$$) as treasurer_link_for_armourer;
select count(*) = 2 as links_logged from audit_events where event_type = 'auth.sign_in_link_created';

-- push subscriptions: saved for yourself only; a device that changes
-- account moves to the new one; nobody reads anyone else's
select pg_temp.act('', $$select public.save_push_subscription('https://push.example/abc', 'k', 'a')$$, true) as signed_out_save_blocked;
select pg_temp.act(:'R', $$select public.save_push_subscription('http://push.example/abc', 'k', 'a')$$, true) as non_https_blocked;
select pg_temp.act(:'R', $$select public.save_push_subscription('https://push.example/abc', 'k', 'a')$$) as member_saves_device;
select pg_temp.act(:'R', $$select public.save_push_subscription('https://push.example/abc', 'k2', 'a2')$$) as member_saves_again;
select count(*) = 1 and min(p256dh) = 'k2' as resave_updates_in_place from push_subscriptions;
select pg_temp.act(:'A', $q$do $x$ begin if (select count(*) from push_subscriptions) > 0 then raise exception 'saw another person''s device'; end if; end $x$$q$) as treasurer_sees_none_of_others;
select pg_temp.act(:'A', $$select public.save_push_subscription('https://push.example/abc', 'k3', 'a3')$$) as same_device_new_account;
select user_id = '00000000-0000-0000-0000-0000000000a1' and count(*) over () = 1 as device_moved_to_treasurer from push_subscriptions;
select pg_temp.act(:'R', $$delete from push_subscriptions$$) as member_cannot_delete_others;
select count(*) = 1 as still_there from push_subscriptions;
select public.verify_audit_chain() = 5 as audit_chain_unchanged_by_push;

-- terms: officers manage them; they can't overlap; members can't change them
select pg_temp.act(:'A', $$insert into terms(name, starts_on, ends_on) values ('Overlap', current_date, current_date + 30)$$, true) as overlapping_term_blocked;
select pg_temp.act(:'A', $$insert into terms(name, starts_on, ends_on) values ('Next term', current_date + 11, current_date + 60)$$) as treasurer_adds_term;
select pg_temp.act(:'E', $$update terms set starts_on = current_date + 5 where name = 'Next term'$$, true) as edit_into_overlap_blocked;
select pg_temp.act(:'R', $$insert into terms(name, starts_on, ends_on) values ('Member term', current_date + 100, current_date + 120)$$, true) as member_adds_term;
select pg_temp.act(:'E', $$delete from terms where name = 'Next term'$$) as armourer_removes_term;
select count(*) = 1 as one_term_left from terms;
