begin;

alter function public.desii_notification_manage(jsonb) set schema desii_private;
revoke all on function desii_private.desii_notification_manage(jsonb) from public,anon,authenticated;

create function public.desii_notification_manage(body jsonb) returns jsonb
language plpgsql security definer set search_path=''
as $$
declare
  caller text := desii_private.firebase_uid();
  operation text := body->>'op';
  owner_alerts jsonb := body->'preferences'->'ownerNewOrders';
  allowed boolean;
  response jsonb;
begin
  if caller is null then raise insufficient_privilege; end if;
  if operation not in ('getPreferences','preferences') then
    return desii_private.desii_notification_manage(body);
  end if;
  allowed := exists(select 1 from public.shop_members where uid=caller and role='owner' and active);
  if operation='preferences' and owner_alerts is not null then
    if jsonb_typeof(owner_alerts) is distinct from 'boolean' then raise invalid_parameter_value; end if;
    if owner_alerts='true'::jsonb and not allowed then raise insufficient_privilege; end if;
  end if;
  if operation='preferences' and allowed then
    perform 1 from public.accounts where uid=caller for update;
    if owner_alerts is null then
      owner_alerts := (select settings->'ownerNewOrders' from desii_private.notification_preferences where uid=caller);
    end if;
  end if;
  response := desii_private.desii_notification_manage(body #- '{preferences,ownerNewOrders}');
  if operation='getPreferences' then
    owner_alerts := (select settings->'ownerNewOrders' from desii_private.notification_preferences where uid=caller);
  elsif allowed and owner_alerts is not null then
    update desii_private.notification_preferences
      set settings=settings || jsonb_build_object('ownerNewOrders',owner_alerts) where uid=caller;
  end if;
  if allowed then
    response := jsonb_set(response,'{preferences,ownerNewOrders}',coalesce(owner_alerts,'false'::jsonb));
  end if;
  return response;
end;
$$;
revoke all on function public.desii_notification_manage(jsonb) from public,anon,authenticated;
grant execute on function public.desii_notification_manage(jsonb) to authenticated;

create function desii_private.queue_owner_notification() returns trigger
language plpgsql security definer set search_path=''
as $$
begin
  if new.status='placed' and new.payment_status='paid' then
    perform desii_private.queue_notification(new.id,m.uid,'owner','new_paid_order','placed')
      from public.shop_members m join desii_private.notification_preferences p on m.uid=p.uid
      where m.shop_id=new.shop_id and m.role='owner' and m.active and p.settings->>'ownerNewOrders'='true';
  end if;
  return new;
end;
$$;
revoke all on function desii_private.queue_owner_notification() from public,anon,authenticated;
create trigger enqueue_owner_notification after insert on public.orders
for each row execute function desii_private.queue_owner_notification();

create or replace function desii_private.claim_notification_delivery()
returns table(event_id text, order_id text, token_id text, token text, payload jsonb, attempt integer)
language sql set search_path=''
as $$
  with candidate as (
    select e.id,e.order_id,t.id as token_id,t.token,e.payload || jsonb_build_object('platform',t.platform) as payload,e.expires_at,d.attempt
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
      or (e.payload->>'audience'='owner' and m.role='owner' and m.active and p.settings->>'ownerNewOrders'='true')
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

commit;
