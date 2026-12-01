begin;

create table desii_private.notification_dispatch_lease (
  id boolean primary key check (id),
  owner uuid not null,
  expires_at timestamptz not null
);
alter table desii_private.notification_dispatch_lease enable row level security;
revoke all on desii_private.notification_dispatch_lease from public,anon,authenticated;

create function desii_private.notify_shop_owners(target_order text,target_shop text,event_type text,event_version text)
returns void language sql security definer set search_path=''
as $$
  select desii_private.queue_notification(target_order,m.uid,'owner',event_type,event_version)
  from public.shop_members m join desii_private.notification_preferences p on p.uid=m.uid
  where m.shop_id=target_shop and m.active and m.role='owner' and p.settings->>'ownerNewOrders'='true';
$$;

create or replace function desii_private.queue_order_notifications() returns trigger
language plpgsql security definer set search_path=''
as $$
declare
  event_type text;
  event_version text;
  current_order public.orders%rowtype;
  assigned_to text;
begin
  if tg_table_name='orders' then
    if tg_op='INSERT' then
      if new.status='placed' and new.payment_status='paid' and exists (
        select 1 from desii_private.notification_preferences
        where uid=new.customer_uid and settings->>'customerOrderUpdates'='true'
      ) then
        perform desii_private.queue_notification(new.id,new.customer_uid,'customer','paid_order_placed','placed');
      end if;
      return new;
    end if;
    if old.status is not distinct from new.status then return new; end if;
    event_version := 'status-'||new.status_version;
    event_type := case new.status when 'accepted' then 'order_accepted' when 'rejected' then 'order_rejected'
      when 'preparing' then 'order_preparing' when 'packed' then 'order_progress'
      when 'food_ready' then 'ready_for_pickup'
      when 'completed' then 'order_completed' when 'cancelled' then 'order_cancelled' end;
    if event_type is null then return new; end if;
    perform desii_private.queue_notification(new.id,new.customer_uid,'customer',event_type,event_version);
    if new.status in ('rejected','cancelled') or (new.status='completed' and new.fulfillment='delivery') then
      perform desii_private.notify_shop_owners(new.id,new.shop_id,event_type,event_version);
    end if;
    if new.status='food_ready' and new.fulfillment='delivery' then
      select partner_uid into assigned_to from public.delivery_assignments where order_id=new.id
        and status in ('assigned','accepted');
      if assigned_to is not null then
        perform desii_private.queue_notification(new.id,assigned_to,'staff','ready_for_pickup',event_version);
      end if;
    end if;
  else
    select * into current_order from public.orders where id=new.order_id;
    event_version := 'assignment-'||new.status_version;
    if tg_op='INSERT' or old.partner_uid is distinct from new.partner_uid or (new.status='assigned' and old.status<>'assigned') then
      event_type := case when tg_op='INSERT' then 'delivery_assigned' else 'delivery_assignment_updated' end;
      perform desii_private.queue_notification(new.order_id,new.partner_uid,'staff',
        case when tg_op='INSERT' and current_order.status='food_ready' then 'delivery_ready_assignment'
          else event_type end,event_version);
      perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_assigned',event_version);
      perform desii_private.notify_shop_owners(new.order_id,new.shop_id,event_type,event_version);
    elsif new.status is distinct from old.status then
      case new.status
        when 'picked_up' then perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_picked_up',event_version);
        when 'out_for_delivery' then perform desii_private.queue_notification(new.order_id,current_order.customer_uid,'customer','delivery_progress',event_version);
        when 'cancelled' then perform desii_private.queue_notification(new.order_id,new.partner_uid,'staff','order_cancelled',event_version);
        else null;
      end case;
    end if;
  end if;
  return new;
end;
$$;
create trigger enqueue_paid_customer_notification after insert on public.orders
for each row execute function desii_private.queue_order_notifications();

create function desii_private.queue_refund_notifications() returns trigger
language plpgsql security definer set search_path=''
as $$
declare
  linked record;
  event_type text;
begin
  if new.status not in ('processed','failed') or old.status is not distinct from new.status then return new; end if;
  select o.id,o.shop_id,o.customer_uid into linked from desii_private.payment_intents p join public.orders o on o.id=p.order_id
  where p.id=new.intent_id;
  if not found then return new; end if;
  event_type := case when new.status='processed' then 'refund_processed' else 'refund_failed' end;
  perform desii_private.queue_notification(linked.id,linked.customer_uid,'customer',event_type,new.id);
  perform desii_private.notify_shop_owners(linked.id,linked.shop_id,event_type,new.id);
  return new;
end;
$$;
create trigger enqueue_refund_notification after update of status on desii_private.payment_refunds
for each row execute function desii_private.queue_refund_notifications();

create function desii_private.queue_delivery_arrival() returns trigger
language plpgsql security definer set search_path=''
as $$
declare
  destination record;
begin
  if new.kind<>'delivery' or not new.active or new.latitude is null or new.accuracy_m>50 then return new; end if;
  select o.customer_uid,d.latitude,d.longitude into destination
  from public.orders o join public.delivery_assignments a on a.order_id=o.id
  join desii_private.quotes q on q.consumed_order_id=o.id
  join desii_private.quote_destinations d on d.quote_id=q.id
  join public.shop_members m on m.shop_id=o.shop_id and m.uid=a.partner_uid
  where o.id=new.order_id and o.payment_status='paid' and a.partner_uid=new.owner_uid and a.status='out_for_delivery'
    and m.active and m.role='delivery'
    and not exists(select 1 from desii_private.notification_outbox where order_id=o.id and payload->>'eventType'='delivery_arriving');
  if found and 12742000 * asin(sqrt(least(1,
    power(sin(radians(destination.latitude-new.latitude)/2),2)
    + cos(radians(new.latitude))*cos(radians(destination.latitude))*power(sin(radians(destination.longitude-new.longitude)/2),2)
  ))) <= 250 then
    perform desii_private.queue_notification(new.order_id,destination.customer_uid,'customer','delivery_arriving','near-destination');
  end if;
  return new;
end;
$$;
create trigger enqueue_delivery_arrival after insert or update of latitude,longitude on desii_private.location_shares
for each row execute function desii_private.queue_delivery_arrival();
create index notification_arrival_by_order on desii_private.notification_outbox(order_id)
  where payload->>'eventType'='delivery_arriving';

create view desii_private.ready_notification_deliveries with (security_invoker=true) as
  select e.id,e.order_id,e.created_at,e.expires_at,t.id as token_id,t.token,
    e.payload||jsonb_build_object('platform',t.platform) as payload,d.attempt
  from desii_private.notification_outbox e
  join public.orders o on o.id=e.order_id
  join desii_private.notification_preferences p on p.uid=e.recipient_uid
  join desii_private.notification_tokens t on t.uid=e.recipient_uid
  left join public.delivery_assignments a on a.order_id=o.id
  left join public.shop_members m on m.shop_id=o.shop_id and m.uid=e.recipient_uid
  left join desii_private.notification_deliveries d on d.event_id=e.id and d.token_id=t.id
  where e.expires_at>statement_timestamp() and (
    d.event_id is null or (d.attempt<8 and (
      (d.result->>'status'='retry' and d.next_attempt_at<=statement_timestamp()) or
      (d.result->>'status'='sending' and d.lease_until<=statement_timestamp())
    ))
  ) and (
    (e.payload->>'audience'='customer' and o.customer_uid=e.recipient_uid and p.settings->>'customerOrderUpdates'='true')
    or (e.payload->>'audience'='staff' and a.partner_uid=e.recipient_uid and m.role='delivery' and m.active
      and p.settings->>'staffDeliveryAssignments'='true'
      and (a.status in ('assigned','accepted','picked_up','out_for_delivery') or e.payload->>'eventType'='order_cancelled'))
    or (e.payload->>'audience'='owner' and m.role='owner' and m.active and p.settings->>'ownerNewOrders'='true')
  );

create or replace function desii_private.claim_notification_delivery()
returns table(event_id text, order_id text, token_id text, token text, payload jsonb, attempt integer)
language sql set search_path=''
as $$
  with candidate as (
    select v.* from desii_private.ready_notification_deliveries v join desii_private.notification_outbox e on e.id=v.id
    order by v.created_at,v.id,v.token_id limit 1 for update of e skip locked
  ), claimed as (
    insert into desii_private.notification_deliveries as deliveries
      (event_id,token_id,result,expires_at,attempt,lease_until)
    select c.id,c.token_id,'{"status":"sending"}',c.expires_at,coalesce(c.attempt+1,1),statement_timestamp()+interval '2 minutes'
      from candidate c
    on conflict(event_id,token_id) do update set result=excluded.result,attempt=excluded.attempt,
      lease_until=excluded.lease_until,next_attempt_at=null
    where deliveries.attempt=excluded.attempt-1
    returning deliveries.event_id,deliveries.token_id,deliveries.attempt
  )
  select d.event_id::text,c.order_id::text,d.token_id::text,c.token,c.payload,d.attempt
  from claimed d join candidate c on c.id=d.event_id and c.token_id=d.token_id;
$$;

revoke all on desii_private.ready_notification_deliveries from public,anon,authenticated;
revoke all on function desii_private.notify_shop_owners(text,text,text,text),
  desii_private.queue_refund_notifications(),desii_private.queue_delivery_arrival() from public,anon,authenticated;
commit;
