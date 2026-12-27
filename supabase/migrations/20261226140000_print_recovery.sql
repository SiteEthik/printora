alter table public.shops add column retention_minutes integer not null default 10 check(retention_minutes between 1 and 129600);
alter table public.print_orders add column delete_at timestamptz;
grant select(delete_at) on public.print_orders to authenticated;
alter table public.print_jobs add column is_reprint boolean not null default false;
drop index public.one_active_job_per_order;
create unique index one_active_job_per_order on public.print_jobs(order_id)
  where status in ('queued','claimed','downloading','spooling');
create index printora_expiry on public.print_orders(delete_at) where delete_at is not null;
-- Preserve the previous day-based policy for historical files.
update public.print_orders o set delete_at=coalesce(o.completed_at,o.cancelled_at,o.updated_at)+make_interval(days=>s.retention_days)
 from public.shops s where o.shop_id=s.id and o.status in ('completed','cancelled','failed');
create or replace function private.print_guard() returns trigger language plpgsql set search_path='' as $$
begin
if not exists(select from public.shops where id=new.shop_id and active and subscription='active' and (valid_until is null or valid_until>now()) for share) then raise exception 'inactive'; end if;
if tg_table_name='print_orders' then
 if tg_op='INSERT' and not exists(select from public.shops where id=new.shop_id and portal_enabled) then raise exception 'closed'; end if;
 if tg_op='UPDATE' then
 if old.status in ('completed','cancelled') and new.status<>old.status then raise exception 'closed'; end if;
 if new.status='cancelled' and old.status='printing' then raise exception 'in progress'; end if;
 if old.status<>new.status then
   if new.status in ('completed','cancelled','failed') then
     new.delete_at:=coalesce(old.delete_at,now()+make_interval(mins=>(select retention_minutes from public.shops where id=new.shop_id)));
   elsif new.status='printing' then new.delete_at:=null;
   end if;
 end if;
 if new.status='completed' and old.status<>'completed' then
 if old.status<>'printing' or exists(select from public.print_jobs where order_id=new.id and status in ('queued','claimed','downloading','spooling')) or not exists(select from public.print_jobs where order_id=new.id and status='spooled') then raise exception 'verify'; end if;
 new.final_amount:=coalesce(new.final_amount,new.estimated_amount);
 insert into public.payments_or_bills(shop_id,order_id,bill_number,subtotal,adjustment) values(new.shop_id,new.id,new.public_id,new.estimated_amount,new.final_amount-new.estimated_amount);
 end if; end if;
elsif tg_op='INSERT' then
 perform 1 from public.print_orders o where o.id=new.order_id and o.shop_id=new.shop_id
   and o.settings=new.settings and (o.delete_at is null or o.delete_at>now())
   and ((not new.is_reprint and o.status in ('pending','failed')) or
     (new.is_reprint and o.status in ('printing','completed') and exists(
       select from public.print_jobs where order_id=o.id and status='spooled'))) for update;
 if not found then raise exception 'expired or invalid job'; end if;
 if not new.is_reprint then
   update public.print_orders set status='printing',updated_at=now() where id=new.order_id;
 end if;
 if not exists(select from public.order_files where order_id=new.order_id) or not exists(select from public.printers where id=new.printer_id and shop_id=new.shop_id and available and online and last_seen_at>now()-interval '100 seconds') then raise exception 'not ready'; end if;
elsif new.status<>old.status then
 if not ((old.status='queued' and new.status='claimed') or (old.status='claimed' and new.status in ('downloading','failed')) or (old.status='downloading' and new.status in ('spooling','failed')) or (old.status='spooling' and new.status='spooled')) then raise exception 'unsafe retry'; end if;
 if new.status='spooled' and not new.is_reprint then
   update public.print_orders set delete_at=now()+make_interval(mins=>(select retention_minutes from public.shops where id=new.shop_id))
   where id=new.order_id and delete_at is null;
 end if;
 if new.status='failed' and not new.is_reprint then update public.print_orders set status='failed' where id=new.order_id; end if;
end if; return new; end $$;
