import postgres from 'npm:postgres@3.4.7';
import { createSendSmsHandler, type HookStore } from './handler.ts';

// No deployment is authorized by adding this file. Staging-only fail-closed pin.
const staging = Deno.env.get('SUPABASE_URL') === 'https://wfjsjsmbesykvvbcsqft.supabase.co';
const databaseUrl = Deno.env.get('SUPABASE_DB_URL');
const sql = staging && databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const store: HookStore = {
  async claim(eventId, payloadHash, phoneHash) {
    if (!sql) return 'blocked';
    return sql.begin(async tx => {
      // Global budget lock serializes count checks and reservations.
      await tx`select pg_advisory_xact_lock(4106,1)`;
      const [prior] = await tx`select payload_hash,status from desii_private.auth_sms_hook_deliveries where event_id=${eventId}`;
      if (prior) return prior.payload_hash === payloadHash && prior.status === 'sent' ? 'sent' : 'blocked';
      const [budget] = await tx`select
        count(*) filter(where created_at>now()-interval '1 hour') as total,
        count(*) filter(where phone_hash=${phoneHash} and created_at>now()-interval '1 hour') as per_phone,
        count(*) filter(where phone_hash=${phoneHash} and created_at>now()-interval '60 seconds') as cooling
        from desii_private.auth_sms_hook_deliveries where created_at>now()-interval '1 hour'`;
      if (Number(budget.total)>=60 || Number(budget.per_phone)>=5 || Number(budget.cooling)>0) return 'blocked';
      await tx`insert into desii_private.auth_sms_hook_deliveries(event_id,payload_hash,phone_hash,status)
        values(${eventId},${payloadHash},${phoneHash},'sending')`;
      return 'send';
    });
  },
  async finish(eventId, status) {
    if (!sql) throw new Error('Hook store unavailable');
    await sql`update desii_private.auth_sms_hook_deliveries set status=${status},updated_at=now()
      where event_id=${eventId} and status='sending'`;
  },
};
const handler = createSendSmsHandler({
  hookSecret: Deno.env.get('SEND_SMS_HOOK_SECRET') ?? '',
  authKey: Deno.env.get('MSG91_AUTH_KEY') ?? '',
  templateId: Deno.env.get('MSG91_OTP_TEMPLATE_ID') ?? '',
  phoneDigestKey: Deno.env.get('DESII_OTP_DIGEST_KEY') ?? '',
}, store);
Deno.serve(request => request.method === 'OPTIONS'
  ? new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
  : Response.json({ error: { message: 'Phone OTP delivery is disabled. Use email OTP.' } }, { status: 410, headers: { 'Cache-Control': 'no-store' } }));
