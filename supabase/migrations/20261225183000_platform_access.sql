-- Only the database operator can nominate a verified owner.
create table private.platform_access (
 user_id uuid primary key references auth.users(id) on delete cascade,
 registered_email text not null,
 enabled_at timestamptz
);
alter table private.platform_access enable row level security;
revoke all on private.platform_access from public,anon,authenticated;

create function public.platform_role() returns text
language sql stable security definer set search_path='' as $$
 select coalesce((
   select case when p.enabled_at is null then 'setup'
               when s.created_at > p.enabled_at then 'active'
               else 'refresh' end
   from private.platform_access p
   join auth.users u on u.id=p.user_id and u.email=p.registered_email and u.email_confirmed_at is not null
   join auth.sessions s on s.user_id=p.user_id and s.id=(auth.jwt()->>'session_id')::uuid
   where p.user_id=auth.uid() and (s.not_after is null or s.not_after>now())
 ),'none')
$$;
revoke all on function public.platform_role() from public,anon;
grant execute on function public.platform_role() to authenticated;

create function public.activate_platform_admin(actor uuid) returns boolean
language sql security definer set search_path='' as $$
 with changed as (
  update private.platform_access p set enabled_at=clock_timestamp()
  from auth.users u where p.user_id=actor and u.id=p.user_id
   and u.email_confirmed_at is not null and u.email=p.registered_email and p.enabled_at is null
  returning p.user_id
 ) select exists(select 1 from changed)
$$;
revoke all on function public.activate_platform_admin(uuid) from public,anon,authenticated;
grant execute on function public.activate_platform_admin(uuid) to service_role;

-- Per-minute buckets shared by all workers. Only hashed request identifiers are kept.
create table private.traffic (
 bucket bigint not null, token text not null, hits integer not null,
 primary key(bucket, token)
);
alter table private.traffic enable row level security;
revoke all on private.traffic from public,anon,authenticated;
create function public.consume_request(token_key text, ceiling integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare minute_id bigint := floor(extract(epoch from now())/60); n integer;
begin
 if random()<0.01 then delete from private.traffic where bucket<minute_id-2; end if;
 insert into private.traffic as t values(minute_id,token_key,1)
 on conflict(bucket,token) do update set hits=t.hits+1 where t.hits<=ceiling
 returning hits into n;
 return coalesce(n<=ceiling,false);
end $$;
revoke all on function public.consume_request(text,integer) from public,anon,authenticated;
grant execute on function public.consume_request(text,integer) to service_role;
