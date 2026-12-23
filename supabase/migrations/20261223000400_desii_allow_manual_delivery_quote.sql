begin;

-- The previous distance-pricing migration left this public wrapper requiring
-- a destination pin. Manual address quotes use the existing private quote
-- path with null coordinates; GPS coordinates remain optional when supplied.
create or replace function public.desii_create_quote(
  target_shop text, requested_items jsonb, fulfillment public.desii_fulfillment,
  address_id text default null, pickup_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
begin
  return desii_private.create_quote(
    target_shop, requested_items, fulfillment, address_id, pickup_at, null, null
  );
end;
$$;

revoke all on function public.desii_create_quote(text,jsonb,public.desii_fulfillment,text,timestamptz)
  from public, anon;
grant execute on function public.desii_create_quote(text,jsonb,public.desii_fulfillment,text,timestamptz)
  to authenticated;

commit;
