begin;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"iss":"https://securetoken.google.com/desi-bytes-dbc89","aud":"desi-bytes-dbc89","sub":"qa-checkout"}', true);
do $$
declare
  item_id text;
  unit_price bigint;
  quote jsonb;
begin
  select m.id, m.price_paise into strict item_id, unit_price
  from public.menu_items m join public.menu_categories c on (c.shop_id,c.id)=(m.shop_id,m.category_id)
  where m.shop_id = 'desi-bites-cafe' and m.available and m.published and c.is_active
  order by m.sort_order, m.id limit 1;
  quote := public.desii_create_quote('desi-bites-cafe',
    jsonb_build_array(jsonb_build_object('menuItemId',item_id,'quantity',2)), 'pickup');
  if (quote->>'totalPaise')::bigint <> 2 * unit_price then raise exception 'Migrated catalog price not used'; end if;
  perform set_config('desii.test_quote',quote->>'quoteId',true);
  begin
    perform public.desii_confirm_paid_order(quote->>'quoteId',repeat('a',32));
    raise exception 'Unpaid order was confirmed';
  exception when check_violation then null;
  end;
end;
$$;

-- Simulates the trusted database result of a verified payment for this SQL test.
-- The customer role cannot write this table.
reset role;
insert into desii_private.payment_intents (id, quote_id, shop_id, customer_uid, amount_paise, provider_id,
  provider_order_id, provider_payment_id, status, created_at, updated_at, verified_at)
select 'qa-payment', id, shop_id, customer_uid, amount_paise, 'razorpay', 'qa-provider-order', 'qa-provider-payment',
  'paid', created_at, now(), now()
from desii_private.quotes where id = current_setting('desii.test_quote');

set local role authenticated;
do $$
declare
  quote_id text := current_setting('desii.test_quote');
  order_id_created text;
begin
  order_id_created := public.desii_confirm_paid_order(quote_id,repeat('a',32));
  if public.desii_confirm_paid_order(quote_id,repeat('a',32)) <> order_id_created then
    raise exception 'Checkout retried as a new order';
  end if;
  if (select count(*) from public.orders where id = order_id_created and status = 'placed' and payment_status = 'paid') <> 1
    or (select count(*) from public.order_items where order_id = order_id_created and quantity = 2) <> 1
    or (select count(*) from public.order_status_history where order_id = order_id_created and version = 1) <> 1 then
    raise exception 'Paid order, lines or initial history missing';
  end if;
end;
$$;

rollback;
