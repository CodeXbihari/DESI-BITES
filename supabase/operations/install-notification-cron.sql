-- Run as the project database administrator after the dispatcher passes a manual invocation.
-- Put the same dedicated dispatch key in Edge Function secrets and Vault.
begin;
do $$
begin
  if (select count(*) from vault.decrypted_secrets
    where name='desii_notification_dispatch_key' and char_length(decrypted_secret)>=32) <> 1 then
    raise exception 'Add the dispatcher key to Supabase Vault before scheduling';
  end if;
  if not exists (
    select 1 from desii_private.notification_deliveries where result->>'status'='sent'
  ) then
    raise exception 'Verify a real device notification using manual dispatch before scheduling';
  end if;
end;
$$;
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.schedule('desii-notification-dispatch','* * * * *',$job$
  select net.http_post(
    url := 'https://cxqulxxpaorglpwowaoq.supabase.co/functions/v1/desii-notification-dispatch',
    headers := jsonb_build_object('Content-Type','application/json','Authorization',
      'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='desii_notification_dispatch_key')),
    body := '{}'::jsonb,
    timeout_milliseconds := 45000
  ) where exists(select 1 from desii_private.ready_notification_deliveries)
    and not exists(select 1 from desii_private.notification_dispatch_lease where expires_at>now());
$job$);
select cron.schedule('desii-expired-dropoff-pins','15 2 * * *',$job$
  select desii_private.purge_expired_delivery_destinations();
  delete from desii_private.auth_otp_challenges where send_window<now()-interval '1 day' and lease_until<=now();
$job$);
commit;
