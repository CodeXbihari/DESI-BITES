-- Apply the owner's approved settings to the Supabase preview shop.
begin;
do $$
begin
  update public.shops
    set latitude=12.916906491090993, longitude=77.51384859428826,
        delivery_radius_meters=3000, delivery_minimum_paise=20000, delivery_fee_paise=0,
        fulfillment_options=case when 'delivery'=any(fulfillment_options) then fulfillment_options
          else array_append(fulfillment_options,'delivery'::public.desii_fulfillment) end,
        delivery_enabled=true, updated_at=statement_timestamp()
    where id='desi-bites-cafe' and (latitude,longitude,delivery_radius_meters,delivery_minimum_paise,
      delivery_fee_paise,delivery_enabled) is distinct from
      (12.916906491090993::double precision,77.51384859428826::double precision,3000,20000::bigint,0::bigint,true);
  if not exists(select 1 from public.shops where id='desi-bites-cafe') then
    raise exception 'Imported Desii Bites shop was not found';
  end if;
end;
$$;
commit;
