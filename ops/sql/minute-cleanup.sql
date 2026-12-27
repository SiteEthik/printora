-- First add printora_url (HTTPS production origin without trailing slash)
-- and printora_cron (same value as CRON_SECRET) in Supabase Vault.
create extension if not exists pg_cron;
create extension if not exists pg_net;
do $$ begin
 if (select count(*) from vault.decrypted_secrets where name in ('printora_url','printora_cron'))<>2
 then raise exception 'Missing Printora Vault secrets'; end if;
end $$;
select cron.schedule('printora-retention','* * * * *',$job$
 select net.http_get(
 url := (select decrypted_secret from vault.decrypted_secrets where name='printora_url') || '/api/cron/retention',
 headers := jsonb_build_object('Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='printora_cron')),
 timeout_milliseconds := 25000);
$job$);
