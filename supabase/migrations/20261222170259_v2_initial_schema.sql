create extension if not exists pgcrypto;
create schema if not exists private;

create table public.shops (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 2 and 120),
  logo_url text,
  address text,
  phone text,
  opening_hours jsonb not null default '{}'::jsonb,
  theme jsonb not null default '{"accent":"#ef6c24","background":"#fffaf2"}'::jsonb,
  portal_enabled boolean not null default true,
  active boolean not null default true,
  retention_days integer not null default 7 check (retention_days between 1 and 90),
  order_prefix text not null default 'SP' check (order_prefix ~ '^[A-Z0-9]{2,8}$'),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.shop_settings (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text, phone text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table public.shop_members (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','operator','viewer')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique(shop_id,user_id)
);
create index shop_members_user_idx on public.shop_members(user_id,active);

create or replace function private.is_shop_member(p_shop_id uuid, allowed_roles text[] default array['owner','admin','operator','viewer'])
returns boolean language sql stable security definer set search_path='' as $$
  select exists(select 1 from public.shop_members m where m.shop_id=p_shop_id and m.user_id=(select auth.uid()) and m.active and m.role=any(allowed_roles));
$$;
revoke all on function private.is_shop_member(uuid,text[]) from public;
grant usage on schema private to authenticated;
grant execute on function private.is_shop_member(uuid,text[]) to authenticated;

create table public.customers (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade,
  name text, mobile text, notes text,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(shop_id,mobile)
);
create index customers_shop_mobile_idx on public.customers(shop_id,mobile);

create table public.printer_devices (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade,
  device_id text not null unique, name text not null, token_hash text not null unique,
  bridge_version text, connection_status text not null default 'offline' check(connection_status in ('online','offline','error')),
  last_seen_at timestamptz, active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index printer_devices_shop_idx on public.printer_devices(shop_id,active);

create table public.printers (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade,
  device_id uuid not null references public.printer_devices(id) on delete cascade,
  system_name text not null, name text not null, is_default boolean not null default false,
  available boolean not null default true, capabilities jsonb not null default '{}'::jsonb,
  last_seen_at timestamptz, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(shop_id,device_id,system_name)
);
create index printers_shop_available_idx on public.printers(shop_id,available);

create table public.pricing_rules (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete cascade,
  service_type text not null default 'printing' check(service_type in ('printing','photocopy','scanning')),
  paper_size text not null check(paper_size in ('A4','A3','A5','Legal','Letter','Custom')),
  print_mode text not null check(print_mode in ('bw','color')),
  paper_side text not null check(paper_side in ('single','double')),
  paper_type text not null default 'standard', price_per_page numeric(10,2) not null check(price_per_page>=0),
  duplex_multiplier numeric(5,2) not null default 1 check(duplex_multiplier>0), active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(shop_id,service_type,paper_size,print_mode,paper_side,paper_type)
);
create index pricing_rules_lookup_idx on public.pricing_rules(shop_id,active,paper_size,print_mode,paper_side);

create table public.print_orders (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete restrict,
  customer_id uuid references public.customers(id) on delete set null, public_id text not null unique,
  status text not null default 'submitted' check(status in ('submitted','pending','processing','printing','completed','failed','cancelled')),
  customer_name text, customer_mobile text,
  customer_mobile_masked text generated always as (case when customer_mobile is null then null else '******'||right(customer_mobile,4) end) stored,
  verification_hash text not null, settings jsonb not null,
  special_instructions text, total_pages integer not null check(total_pages>0),
  pricing_rule_id uuid references public.pricing_rules(id) on delete set null,
  estimated_amount numeric(12,2) not null check(estimated_amount>=0), final_amount numeric(12,2) check(final_amount>=0),
  manual_adjustment_reason text, idempotency_key text not null,
  cancellation_reason text, completed_at timestamptz, cancelled_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(shop_id,idempotency_key)
);
create index print_orders_shop_created_idx on public.print_orders(shop_id,created_at desc);
create index print_orders_shop_status_idx on public.print_orders(shop_id,status,created_at desc);
create index print_orders_customer_idx on public.print_orders(shop_id,customer_mobile) where customer_mobile is not null;

create table public.order_files (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete restrict,
  order_id uuid not null references public.print_orders(id) on delete cascade,
  storage_path text not null unique, original_name text not null, mime_type text not null check(mime_type in ('application/pdf','image/jpeg','image/png')),
  size_bytes bigint not null check(size_bytes>0 and size_bytes<=104857600), page_count integer not null check(page_count between 1 and 2000),
  scan_status text not null default 'pending' check(scan_status in ('pending','clean','rejected','unavailable')),
  created_at timestamptz not null default now()
);
create index order_files_order_idx on public.order_files(order_id);

create table public.print_jobs (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete restrict,
  order_id uuid not null references public.print_orders(id) on delete restrict,
  printer_id uuid not null references public.printers(id) on delete restrict,
  device_id uuid references public.printer_devices(id) on delete restrict,
  requested_by uuid references auth.users(id) on delete set null,
  status text not null default 'queued' check(status in ('queued','claimed','downloading','spooling','spooled','failed','cancelled')),
  settings jsonb not null, idempotency_key text not null, attempt integer not null default 1 check(attempt between 1 and 10),
  bridge_message text, error_code text, claimed_at timestamptz, spooled_at timestamptz, failed_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  unique(shop_id,idempotency_key)
);
create unique index one_active_job_per_order on public.print_jobs(order_id) where status in ('queued','claimed','downloading','spooling','spooled');
create index print_jobs_queue_idx on public.print_jobs(shop_id,status,created_at);

create table public.payments_or_bills (
  id uuid primary key default gen_random_uuid(), shop_id uuid not null references public.shops(id) on delete restrict,
  order_id uuid not null unique references public.print_orders(id) on delete restrict,
  bill_number text not null, subtotal numeric(12,2) not null check(subtotal>=0), adjustment numeric(12,2) not null default 0,
  total numeric(12,2) generated always as (subtotal+adjustment) stored,
  payment_status text not null default 'unpaid' check(payment_status in ('unpaid','paid','void')),
  payment_method text, paid_at timestamptz, created_at timestamptz not null default now(), unique(shop_id,bill_number)
);

create table public.order_status_history (
  id bigint generated always as identity primary key, shop_id uuid not null references public.shops(id) on delete restrict,
  order_id uuid not null references public.print_orders(id) on delete cascade,
  from_status text, to_status text not null, changed_by uuid references auth.users(id) on delete set null,
  note text, created_at timestamptz not null default now()
);
create index order_status_history_order_idx on public.order_status_history(order_id,created_at);

create table public.audit_logs (
  id bigint generated always as identity primary key, shop_id uuid not null references public.shops(id) on delete restrict,
  actor_user_id uuid references auth.users(id) on delete set null, actor_device_id uuid references public.printer_devices(id) on delete set null,
  action text not null, entity_type text not null, entity_id text, metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index audit_logs_shop_created_idx on public.audit_logs(shop_id,created_at desc);

create or replace function public.claim_next_print_job(p_device_id uuid,p_shop_id uuid)
returns table(id uuid,order_id uuid,printer_name text,settings jsonb)
language plpgsql security definer set search_path='' as $$
declare v_job public.print_jobs%rowtype;
begin
  if not exists(select 1 from public.printer_devices d where d.id=p_device_id and d.shop_id=p_shop_id and d.active) then raise exception 'Invalid device'; end if;
  select j.* into v_job from public.print_jobs j join public.printers p on p.id=j.printer_id
  where j.shop_id=p_shop_id and j.status='queued' and p.device_id=p_device_id and p.available
  order by j.created_at for update of j skip locked limit 1;
  if v_job.id is null then return; end if;
  update public.print_jobs set status='claimed',device_id=p_device_id,claimed_at=now(),updated_at=now() where print_jobs.id=v_job.id;
  return query select v_job.id,v_job.order_id,p.system_name,v_job.settings from public.printers p where p.id=v_job.printer_id;
end; $$;
revoke all on function public.claim_next_print_job(uuid,uuid) from public,anon,authenticated;
grant execute on function public.claim_next_print_job(uuid,uuid) to service_role;

do $$ begin
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
  values('print-documents','print-documents',false,104857600,array['application/pdf','image/jpeg','image/png'])
  on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
end $$;

alter table public.shops enable row level security;
alter table public.shop_settings enable row level security;
alter table public.profiles enable row level security;
alter table public.shop_members enable row level security;
alter table public.customers enable row level security;
alter table public.printer_devices enable row level security;
alter table public.printers enable row level security;
alter table public.pricing_rules enable row level security;
alter table public.print_orders enable row level security;
alter table public.order_files enable row level security;
alter table public.print_jobs enable row level security;
alter table public.payments_or_bills enable row level security;
alter table public.order_status_history enable row level security;
alter table public.audit_logs enable row level security;

create policy shops_member_select on public.shops for select to authenticated using(private.is_shop_member(id));
create policy shops_admin_update on public.shops for update to authenticated using(private.is_shop_member(id,array['owner','admin'])) with check(private.is_shop_member(id,array['owner','admin']));
create policy profiles_self on public.profiles for select to authenticated using(id=(select auth.uid()));
create policy profiles_self_update on public.profiles for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy members_select on public.shop_members for select to authenticated using(user_id=(select auth.uid()) or private.is_shop_member(shop_id,array['owner','admin']));

create policy settings_member_all on public.shop_settings for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin'])) with check(private.is_shop_member(shop_id,array['owner','admin']));
create policy customers_member_all on public.customers for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin','operator'])) with check(private.is_shop_member(shop_id,array['owner','admin','operator']));
create policy devices_member_select on public.printer_devices for select to authenticated using(private.is_shop_member(shop_id));
create policy devices_admin_write on public.printer_devices for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin'])) with check(private.is_shop_member(shop_id,array['owner','admin']));
create policy printers_member_select on public.printers for select to authenticated using(private.is_shop_member(shop_id));
create policy printers_admin_write on public.printers for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin'])) with check(private.is_shop_member(shop_id,array['owner','admin']));
create policy pricing_member_select on public.pricing_rules for select to authenticated using(private.is_shop_member(shop_id));
create policy pricing_admin_write on public.pricing_rules for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin'])) with check(private.is_shop_member(shop_id,array['owner','admin']));
create policy orders_member_select on public.print_orders for select to authenticated using(private.is_shop_member(shop_id));
create policy orders_staff_update on public.print_orders for update to authenticated using(private.is_shop_member(shop_id,array['owner','admin','operator'])) with check(private.is_shop_member(shop_id,array['owner','admin','operator']));
create policy files_member_select on public.order_files for select to authenticated using(private.is_shop_member(shop_id));
create policy jobs_member_select on public.print_jobs for select to authenticated using(private.is_shop_member(shop_id));
create policy jobs_staff_insert on public.print_jobs for insert to authenticated with check(private.is_shop_member(shop_id,array['owner','admin','operator']) and requested_by=(select auth.uid()));
create policy bills_member_all on public.payments_or_bills for all to authenticated using(private.is_shop_member(shop_id,array['owner','admin','operator'])) with check(private.is_shop_member(shop_id,array['owner','admin','operator']));
create policy history_member_select on public.order_status_history for select to authenticated using(private.is_shop_member(shop_id));
create policy audit_member_select on public.audit_logs for select to authenticated using(private.is_shop_member(shop_id,array['owner','admin']));
create policy storage_shop_member_read on storage.objects for select to authenticated using(bucket_id='print-documents' and private.is_shop_member(((storage.foldername(name))[1])::uuid));

grant usage on schema public to authenticated;
grant select on public.shops,public.shop_members,public.printers,public.pricing_rules,public.order_files,public.print_jobs,public.order_status_history,public.audit_logs to authenticated;
grant select(id,shop_id,device_id,name,bridge_version,connection_status,last_seen_at,active,created_at,updated_at) on public.printer_devices to authenticated;
grant select(id,shop_id,customer_id,public_id,status,customer_name,customer_mobile_masked,settings,special_instructions,total_pages,pricing_rule_id,estimated_amount,final_amount,manual_adjustment_reason,cancellation_reason,completed_at,cancelled_at,created_at,updated_at) on public.print_orders to authenticated;
grant select,insert,update on public.shop_settings,public.customers,public.payments_or_bills to authenticated;
grant update on public.shops,public.profiles,public.print_orders to authenticated;
grant insert on public.print_jobs to authenticated;

alter publication supabase_realtime add table public.print_orders,public.print_jobs,public.printer_devices;
