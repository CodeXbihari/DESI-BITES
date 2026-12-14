begin;

-- Day 4 test readiness only. The invoking script accepts only staging ref
-- wfjsjsmbesykvvbcsqft. This synthetic shop is never matched in production.
do $guard$
declare
  matched integer;
begin
  select count(*) into matched
  from public.shops
  where id = 'qa3-restaurant'
    and name = 'Synthetic Day 3 Restaurant';
  if matched <> 1 then
    raise exception 'Expected the single synthetic staging test shop';
  end if;
end
$guard$;

update public.shops
set accepts_orders = true,
    delivery_enabled = true,
    latitude = 12.916906491090993,
    longitude = 77.51384859428826,
    delivery_radius_meters = 3000,
    delivery_minimum_paise = 20000,
    delivery_fee_paise = 0,
    updated_at = statement_timestamp()
where id = 'qa3-restaurant'
  and name = 'Synthetic Day 3 Restaurant';

commit;
