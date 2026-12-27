-- Run manually as database operator AFTER all three existing migrations.
-- Replace the UUID and email with the verified Auth user. Never run as a public RPC.
begin;
do $$
declare target_uid uuid := '00000000-0000-0000-0000-000000000000';
        target_email text := 'REPLACE_WITH_VERIFIED_EMAIL';
begin
  if not exists (select 1 from auth.users where id=target_uid and email=target_email and email_confirmed_at is not null) then
    raise exception 'Verified UID/email pair not found';
  end if;
  insert into private.platform_access(user_id, registered_email)
  values (target_uid, target_email) on conflict (user_id) do nothing;
  if not exists (select 1 from private.platform_access where user_id=target_uid and registered_email=target_email) then
    raise exception 'Existing nomination email differs; inspect manually';
  end if;
end $$;
commit;
