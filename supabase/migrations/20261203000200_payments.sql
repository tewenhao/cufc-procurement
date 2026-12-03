-- Recording purchases: receipt file limits, and payment records that can't
-- be changed once the treasurer has repaid them.

-- Receipts are phone photos or PDFs.
update storage.buckets
set file_size_limit = 10 * 1024 * 1024,
    allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf']
where id = 'receipts';

-- Once reimbursed, who paid, how much and the receipt are final. Before
-- that, an armourer can correct a mistake (the audit log keeps both).
create function public.guard_paid_record()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.payment_status = 'reimbursed'
     and (new.payer_id is distinct from old.payer_id
          or new.amount_paid_gbp is distinct from old.amount_paid_gbp
          or new.receipt_path is distinct from old.receipt_path
          or new.payment_status is distinct from old.payment_status) then
    raise exception 'This payment has been reimbursed and can no longer change' using errcode = '42501';
  end if;
  if new.delivery_status = 'received' and old.delivery_status = 'received'
     and (new.received_by is distinct from old.received_by or new.received_at is distinct from old.received_at) then
    raise exception 'Already marked received' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger orders_guard_paid_record before update on public.orders
  for each row execute function public.guard_paid_record();

-- Money spent stays on the books: a paid request can't be cancelled.
create function public.guard_cancel_paid()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled'
     and exists (select 1 from public.orders o where o.request_id = new.id and o.payment_status <> 'unpaid') then
    raise exception 'This has been paid for, so it can''t be cancelled' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger requests_guard_cancel_paid before update on public.requests
  for each row execute function public.guard_cancel_paid();
