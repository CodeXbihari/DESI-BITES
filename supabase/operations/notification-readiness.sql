-- SELECT-only preflight. Counts and boolean flags only; never return tokens/keys.
select jsonb_build_object(
  'database_timezone', current_setting('TimeZone'),
  'cron_installed', exists(select 1 from pg_extension where extname='pg_cron'),
  'http_installed', exists(select 1 from pg_extension where extname='pg_net'),
  'dispatch_key_present', exists(select 1 from vault.secrets
    where name='desii_notification_dispatch_key'),
  'registered_devices', (select count(*) from desii_private.notification_tokens),
  'queued_events', (select count(*) from desii_private.notification_outbox),
  'sent_deliveries', (select count(*) from desii_private.notification_deliveries
    where result->>'status'='sent'),
  'active_worker', exists(select 1 from desii_private.notification_dispatch_lease
    where expires_at > now())
) as notification_readiness;
