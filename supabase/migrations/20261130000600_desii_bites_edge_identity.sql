begin;

-- Edge Functions ask PostgREST to verify the actual Firebase bearer token.
-- Caller identity comes exclusively from the verified Firebase claims.
create function public.desii_session_uid() returns text
language sql stable set search_path = ''
as $$ select desii_private.firebase_uid() $$;
revoke all on function public.desii_session_uid() from public, anon, authenticated;
grant execute on function public.desii_session_uid() to authenticated;

commit;
