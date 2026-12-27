-- Run once after V2. Existing stores retain service.
alter table public.shops add column subscription text not null default 'active' check(subscription in ('pending','active','suspended')),
 add column valid_until timestamptz, add column owner_label text, add column contact_email text, add column requested_at timestamptz, add column payment_ref text;
alter table public.shops alter column subscription set default 'pending';
alter table public.printers add column online boolean default false not null;
create unique index printora_default on public.printers(shop_id) where is_default;
create index printora_requests on public.shops(requested_at);
-- All business writes go through checked server routes.
do $$ declare t text; begin
foreach t in array array['shops','shop_settings','profiles','shop_members','customers','printer_devices','printers','pricing_rules','print_orders','order_files','print_jobs','payments_or_bills','order_status_history','audit_logs'] loop
execute format('revoke all on public.%I from public,anon,authenticated',t);
execute format('grant all on public.%I to service_role',t);
end loop; end $$;
grant usage,select on all sequences in schema public to service_role;
drop policy if exists storage_shop_member_read on storage.objects;
grant select on public.shops,public.shop_members,public.printers,public.pricing_rules,public.order_files,public.print_jobs,public.order_status_history,public.audit_logs to authenticated;
grant select(id,shop_id,device_id,name,bridge_version,connection_status,last_seen_at,active,created_at,updated_at) on public.printer_devices to authenticated;
grant select(id,shop_id,public_id,status,customer_name,customer_mobile_masked,settings,special_instructions,total_pages,estimated_amount,final_amount,completed_at,created_at,updated_at) on public.print_orders to authenticated;
create or replace function private.is_shop_member(p_shop_id uuid, allowed_roles text[] default array['owner','admin','operator','viewer'])
returns boolean language sql stable security definer set search_path='' as $$
 select exists(select from public.shop_members m join public.shops s on s.id=m.shop_id where m.shop_id=p_shop_id and m.user_id=(select auth.uid()) and m.active and m.role=any(allowed_roles) and s.active and s.subscription='active' and (s.valid_until is null or s.valid_until>now()))
$$;
create function public.open_store(actor uuid, info jsonb, rates jsonb) returns uuid language plpgsql set search_path='' as $$
declare sid uuid;
begin
perform pg_advisory_xact_lock(hashtext(actor::text));
if (select count(*) from public.shop_members where user_id=actor and role='owner')>=20 then raise exception 'store limit'; end if;
insert into public.shops(slug,name,address,phone,owner_label,contact_email,opening_hours,requested_at,subscription,portal_enabled)
values(info->>'slug',info->>'name',info->>'address',info->>'phone',info->>'owner',info->>'email',jsonb_build_object('text',info->>'hours'),now(),'pending',true) returning id into sid;
insert into public.shop_members(shop_id,user_id,role) values(sid,actor,'owner');
insert into public.shop_settings(shop_id) values(sid);
insert into public.pricing_rules(shop_id,paper_size,print_mode,paper_side,price_per_page)
select sid,paper,mode,side,price from jsonb_to_recordset(rates) as r(paper text,mode text,side text,price numeric);
insert into public.audit_logs(shop_id,actor_user_id,action,entity_type) values(sid,actor,'store.requested','shop');
return sid; end $$;
create function public.store_plan(actor uuid,sid uuid,decision text,days integer,ref text) returns void language plpgsql set search_path='' as $$
begin
if decision='approve' and days between 1 and 3660 then
update public.shops set subscription='active',valid_until=greatest(valid_until,now())+make_interval(days=>days),requested_at=null,updated_at=now() where id=sid and (requested_at is not null or subscription<>'active' or valid_until<=now());
elsif decision='suspend' then
update public.shops set subscription='suspended',requested_at=null,updated_at=now() where id=sid;
elsif decision='request' then
update public.shops set requested_at=now(),payment_ref=ref,updated_at=now() where id=sid and exists(select from public.shop_members where user_id=actor and shop_id=sid and active and role='owner');
else raise exception 'invalid'; end if;
if not found then raise exception 'no change'; end if;
insert into public.audit_logs(shop_id,actor_user_id,action,entity_type,metadata) values(sid,actor,'plan.'||decision,'shop',jsonb_build_object('days',days));
end $$;
revoke all on function public.open_store(uuid,jsonb,jsonb),public.store_plan(uuid,uuid,text,integer,text) from public,anon,authenticated;
grant execute on function public.open_store(uuid,jsonb,jsonb),public.store_plan(uuid,uuid,text,integer,text) to service_role;

create function private.print_guard() returns trigger language plpgsql set search_path='' as $$
begin
if not exists(select from public.shops where id=new.shop_id and active and subscription='active' and (valid_until is null or valid_until>now()) for share) then raise exception 'inactive'; end if;
if tg_table_name='print_orders' then
 if tg_op='INSERT' and not exists(select from public.shops where id=new.shop_id and portal_enabled) then raise exception 'closed'; end if;
 if tg_op='UPDATE' then
 if old.status in ('completed','cancelled') and new.status<>old.status then raise exception 'closed'; end if;
 if new.status='cancelled' and old.status='printing' then raise exception 'in progress'; end if;
 if new.status='completed' and old.status<>'completed' then
 if old.status<>'printing' or not exists(select from public.print_jobs where order_id=new.id and status='spooled') then raise exception 'verify'; end if;
 new.final_amount:=coalesce(new.final_amount,new.estimated_amount);
 insert into public.payments_or_bills(shop_id,order_id,bill_number,subtotal,adjustment) values(new.shop_id,new.id,new.public_id,new.estimated_amount,new.final_amount-new.estimated_amount);
 end if; end if;
elsif tg_op='INSERT' then
 update public.print_orders set status='printing',updated_at=now() where id=new.order_id and shop_id=new.shop_id and status in ('pending','failed') and settings=new.settings;
 if not found or not exists(select from public.order_files where order_id=new.order_id) or not exists(select from public.printers where id=new.printer_id and shop_id=new.shop_id and available and online and last_seen_at>now()-interval '100 seconds') then raise exception 'not ready'; end if;
elsif new.status<>old.status then
 if not ((old.status='queued' and new.status='claimed') or (old.status='claimed' and new.status in ('downloading','failed')) or (old.status='downloading' and new.status in ('spooling','failed')) or (old.status='spooling' and new.status='spooled')) then raise exception 'unsafe retry'; end if;
 if new.status='failed' then update public.print_orders set status='failed' where id=new.order_id; end if;
end if; return new; end $$;
create trigger guard_orders before insert or update of status on public.print_orders for each row execute function private.print_guard();
create trigger guard_jobs before insert or update of status on public.print_jobs for each row execute function private.print_guard();
create function public.store_totals(sid uuid) returns jsonb language sql stable set search_path='' as $$
with dates as (select date_trunc('day',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as today,date_trunc('month',now() at time zone 'Asia/Kolkata') at time zone 'Asia/Kolkata' as month_start)
select jsonb_build_object('today',count(*) filter(where created_at>=today),'active',count(*) filter(where status in ('pending','processing','printing')),'done',count(*) filter(where completed_at>=today),'sales',coalesce(sum(final_amount) filter(where completed_at>=today),0),'month',coalesce(sum(final_amount) filter(where completed_at>=month_start),0)) from public.print_orders,dates where shop_id=sid and status<>'submitted'
$$;
revoke all on function public.store_totals(uuid) from public,anon,authenticated;
grant execute on function public.store_totals(uuid) to service_role;
