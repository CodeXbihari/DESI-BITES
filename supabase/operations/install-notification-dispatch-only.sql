-- PRODUCTION CHANGE: execute only after separate approval and a verified device push.
-- Installs only the notification dispatcher. Does not run migrations or cleanup jobs.
begin;

do $$
begin
  if (select count(*) from vault.decrypted_secrets
      where name = 'desii_notification_dispatch_key'
        and char_length(decrypted_secret) >= 32) <> 1 then
    raise exception 'A unique valid notification dispatch key is required in Vault';
  end if;
  if not exists (select 1 from desii_private.notification_deliveries
      where result->>'status' = 'sent') then
    raise exception 'Verify a real device push through manual dispatch before scheduling';
  end if;
  if to_regclass('desii_private.ready_notification_deliveries') is null
      or to_regclass('desii_private.notification_dispatch_lease') is null then
    raise exception 'Notification queue prerequisites are missing';
  end if;
end;
$$;

create extension if not exists pg_cron;
create extension if not exists pg_net;

do $installer$
declare
  target_name constant text := 'desii-notification-dispatch';
  target_schedule constant text := '* * * * *';
  target_command constant text := $command$
select net.http_post(
  url := 'https://cxqulxxpaorglpwowaoq.supabase.co/functions/v1/desii-notification-dispatch',
  headers := jsonb_build_object('Content-Type','application/json','Authorization',
    'Bearer ' || (select decrypted_secret from vault.decrypted_secrets
      where name='desii_notification_dispatch_key')),
  body := '{}'::jsonb,
  timeout_milliseconds := 45000
) where exists(select 1 from desii_private.ready_notification_deliveries)
  and not exists(select 1 from desii_private.notification_dispatch_lease where expires_at>now());
$command$;
  existing_count integer;
  existing_job record;
begin
  perform pg_advisory_xact_lock(4103, 1);
  if exists(select 1 from cron.job
      where command like '%functions/v1/desii-notification-dispatch%'
        and jobname is distinct from target_name) then
    raise exception 'A differently named dispatcher job requires operator review';
  end if;
  select count(*) into existing_count from cron.job where jobname=target_name;
  if existing_count > 1 then
    raise exception 'Duplicate notification jobs require operator review';
  end if;
  if existing_count = 1 then
    select * into existing_job from cron.job where jobname=target_name;
    if existing_job.schedule is distinct from target_schedule
      or btrim(existing_job.command) is distinct from btrim(target_command)
      or existing_job.active is distinct from true
      or existing_job.username is distinct from current_user
      or existing_job.database is distinct from current_database() then
      raise exception 'Existing notification job differs; refusing to overwrite it';
    end if;
  else
    perform cron.schedule(target_name, target_schedule, target_command);
  end if;
end;
$installer$;
commit;

-- The minute schedule does not depend on timezone. Inspect failures using
-- cron.job_run_details and the notification delivery records; SQL execution
-- success alone does not prove HTTP success or device receipt.
-- Approved rollback: select cron.unschedule('desii-notification-dispatch');
-- Leave extensions, Vault and queued notification records intact on rollback.
