begin;
insert into public.accounts(uid) values ('qa-subscriber');
insert into public.shops(id,name,fulfillment_options) values ('qa-shop','Fixture','{pickup}');
insert into public.orders(id,shop_id,customer_uid,fulfillment,status,status_version,payment_status,
  subtotal_paise,discount_paise,delivery_fee_paise,total_paise,created_at,updated_at)
values ('qa-notification','qa-shop','qa-subscriber','pickup','placed',1,'paid',1000,0,0,1000,now(),now());
insert into desii_private.notification_tokens(id,uid,token,platform,updated_at)
values ('qa-retry-token','qa-subscriber','qa-device-token-3456','android',now());
insert into desii_private.notification_preferences(uid,settings,updated_at)
values ('qa-subscriber','{"customerOrderUpdates":true,"staffDeliveryAssignments":false}',now());
select desii_private.queue_notification('qa-notification','qa-subscriber','customer','order_accepted','status-2');

do $$
declare
  event text;
  attempt_number integer;
begin
  select c.event_id,c.attempt into event,attempt_number from desii_private.claim_notification_delivery() c;
  if event is null or attempt_number <> 1 then raise exception 'First notification claim failed'; end if;
  if exists(select 1 from desii_private.claim_notification_delivery()) then raise exception 'Active lease was claimed twice'; end if;
  if not desii_private.finish_notification_delivery(event,'qa-retry-token',1,'retry') then raise exception 'Could not retry'; end if;
  if exists(select 1 from desii_private.claim_notification_delivery()) then raise exception 'Retried before the dispatch delay'; end if;
  update desii_private.notification_deliveries set next_attempt_at=now()-interval '1 second' where event_id=event;
  select c.attempt into attempt_number from desii_private.claim_notification_delivery() c;
  if attempt_number is distinct from 2 then raise exception 'Retry did not increment attempt count'; end if;
  if desii_private.finish_notification_delivery(event,'qa-retry-token',1,'sent') then raise exception 'Stale worker was able to complete a retry'; end if;
  if not desii_private.finish_notification_delivery(event,'qa-retry-token',2,'sent') then raise exception 'Could not mark dispatch sent'; end if;
  if exists(select 1 from desii_private.claim_notification_delivery()) then raise exception 'Sent notification was re-queued'; end if;
end $$;
rollback;
