begin;

alter table desii_private.notification_deliveries
  add column attempt integer not null default 1 check (attempt between 1 and 8),
  add column next_attempt_at timestamptz,
  add column lease_until timestamptz;

create function desii_private.claim_notification_delivery()
returns table(event_id text, order_id text, token_id text, token text, payload jsonb, attempt integer)
language sql set search_path=''
as $$
  with candidate as (
    select e.id,e.order_id,t.id as token_id,t.token,e.payload,e.expires_at,d.attempt
    from desii_private.notification_outbox e
    join public.orders o on o.id=e.order_id
    join desii_private.notification_preferences p on p.uid=e.recipient_uid
    join desii_private.notification_tokens t on t.uid=e.recipient_uid
    left join public.delivery_assignments a on a.order_id=o.id
    left join public.shop_members m on m.shop_id=o.shop_id and m.uid=e.recipient_uid
    left join desii_private.notification_deliveries d on d.event_id=e.id and d.token_id=t.id
    where e.expires_at > statement_timestamp() and (
      d.event_id is null or (d.attempt<8 and (
        (d.result->>'status'='retry' and d.next_attempt_at<=statement_timestamp())
        or (d.result->>'status'='sending' and d.lease_until<=statement_timestamp())
      ))
    ) and (
      (e.payload->>'audience'='customer' and o.customer_uid=e.recipient_uid and p.settings->>'customerOrderUpdates'='true')
      or (e.payload->>'audience'='staff' and a.partner_uid=e.recipient_uid and m.role='delivery' and m.active and p.settings->>'staffDeliveryAssignments'='true')
    )
    order by e.created_at,e.id,t.id limit 1 for update of e skip locked
  ), claimed as (
    insert into desii_private.notification_deliveries as deliveries
      (event_id,token_id,result,expires_at,attempt,lease_until)
    select c.id,c.token_id,'{"status":"sending"}',c.expires_at,coalesce(c.attempt+1,1),statement_timestamp()+interval '2 minutes'
      from candidate c
    on conflict(event_id,token_id) do update set
      result=excluded.result,attempt=excluded.attempt,lease_until=excluded.lease_until,next_attempt_at=null
    where deliveries.attempt=excluded.attempt-1
    returning deliveries.event_id,deliveries.token_id,deliveries.attempt
  )
  select d.event_id::text,c.order_id::text,d.token_id::text,c.token,c.payload,d.attempt
  from claimed d join candidate c on c.id=d.event_id and c.token_id=d.token_id;
$$;

create function desii_private.finish_notification_delivery(target_event text,target_token text,attempt_number integer,outcome text)
returns boolean language plpgsql set search_path=''
as $$
declare owner_account text;
begin
  if outcome not in ('sent','retry','invalid','failed') or outcome is null then raise invalid_parameter_value; end if;
  update desii_private.notification_deliveries d set
    result=jsonb_build_object('status',case when outcome='retry' and d.attempt=8 then 'failed' else outcome end),
    lease_until=null,
    next_attempt_at=case when outcome='retry' and d.attempt<8
      then statement_timestamp()+make_interval(secs=>least(3600,30*power(2,d.attempt-1))::double precision) end
  where d.event_id=target_event and d.token_id=target_token and d.attempt=attempt_number and d.result->>'status'='sending';
  if not found then return false; end if;
  if outcome='invalid' then
    select recipient_uid into owner_account from desii_private.notification_outbox where id=target_event;
    delete from desii_private.notification_tokens where id=target_token and uid=owner_account;
  end if;
  return true;
end;
$$;

revoke all on function desii_private.claim_notification_delivery(),
  desii_private.finish_notification_delivery(text,text,integer,text) from public,anon,authenticated;
commit;
