import postgres from 'npm:postgres@3.4.7';
import { cert, initializeApp } from 'npm:firebase-admin@14.5.1/app';
import { getAppCheck } from 'npm:firebase-admin@14.5.1/app-check';
import { getAuth, type UserRecord } from 'npm:firebase-admin@14.5.1/auth';
import { createHmac, randomUUID } from 'node:crypto';

const projectId = 'desi-bytes-dbc89';
const databaseUrl = Deno.env.get('SUPABASE_DB_URL');
const sql = databaseUrl ? postgres(databaseUrl, { max: 2, prepare: false }) : null;
const msg91Base = 'https://control.msg91.com/api/v5/otp';
type Tx = postgres.TransactionSql;
type Phase = 'send' | 'resend' | 'verify';
class Failure extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const unavailable = () => new Failure(503, 'Sign-in is temporarily unavailable.');
const invalid = (message = 'Invalid sign-in request.') => new Failure(400, message);
const expired = () => new Failure(410, 'This code expired or was already used. Request a new code.');
const limited = () => new Failure(429, 'Please wait before trying again.');
const providerFailure = () => new Failure(502, 'The SMS service could not complete the request.');
const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

let firebaseApp: ReturnType<typeof initializeApp> | undefined;
function firebase() {
  if (firebaseApp) return firebaseApp;
  const raw = Deno.env.get('FIREBASE_AUTH_SERVICE_ACCOUNT_JSON');
  if (!raw) throw unavailable();
  let account;
  try { account = JSON.parse(raw); } catch { throw unavailable(); }
  if (account.project_id !== projectId || !account.client_email?.endsWith('@' + projectId + '.iam.gserviceaccount.com')
    || typeof account.private_key !== 'string') throw unavailable();
  return firebaseApp = initializeApp({ projectId, credential: cert(account) }, 'desii-spark-auth');
}

async function ensureRole(tx: Tx, uid: string) {
  await tx`select pg_advisory_xact_lock(4102,hashtext(${uid}))`;
  const auth = getAuth(firebase());
  const user = await auth.getUser(uid);
  if (user.disabled) throw new Failure(403, 'This account is disabled.');
  const claims = user.customClaims ?? {};
  if (Object.hasOwn(claims, 'role') && claims.role !== 'authenticated') {
    throw new Failure(409, 'This account needs a sign-in review. Contact support.');
  }
  if (claims.role !== 'authenticated') await auth.setCustomUserClaims(uid, { ...claims, role: 'authenticated' });
}

async function msg91(phase: Phase, phone: string, authKey: string, template: string, code?: string) {
  const url = new URL(msg91Base + (phase === 'verify' ? '/verify' : phase === 'resend' ? '/retry' : ''));
  url.searchParams.set('mobile', phone.slice(1));
  if (phase === 'send') {
    url.searchParams.set('template_id', template);
    url.searchParams.set('otp_length', '6');
    url.searchParams.set('otp_expiry', '5');
  } else if (phase === 'resend') {
    url.searchParams.set('authkey', authKey);
    url.searchParams.set('retrytype', 'text');
  } else {
    url.searchParams.set('otp', code!);
  }
  try {
    const response = await fetch(url, {
      method: phase === 'send' ? 'POST' : 'GET',
      headers: { authkey: authKey, 'content-type': 'application/json' },
      ...(phase === 'send' ? { body: '{}' } : {}),
      signal: AbortSignal.timeout(9000),
    });
    const result = await response.json();
    if (response.ok && result?.type === 'success' && (phase !== 'send' || result.request_id)) return 'success';
    if (phase === 'verify' && (response.ok || response.status === 400) && result?.type === 'error') {
      const message = String(result.message ?? '').toLowerCase();
      if (message.includes('expir')) return 'expired';
      if (/invalid otp|otp mismatch|incorrect|wrong otp/.test(message)) return 'invalid';
    }
  } catch { /* Provider request or response could not be verified. */ }
  throw providerFailure();
}

async function reserveSms(tx: Tx) {
  const changed = await tx`
    insert into desii_private.auth_sms_budget(id,window_started,requests) values (true,now(),1)
    on conflict(id) do update set
      requests=case when auth_sms_budget.window_started <= now()-interval '1 hour'
        then 1 else auth_sms_budget.requests+1 end,
      window_started=case when auth_sms_budget.window_started <= now()-interval '1 hour'
        then now() else auth_sms_budget.window_started end
    where auth_sms_budget.window_started <= now()-interval '1 hour' or auth_sms_budget.requests<60
    returning id`;
  if (!changed.length) throw limited();
}

async function reserve(phase: Phase, phoneDigest: string, body: Record<string, unknown>) {
  return sql!.begin(async tx => {
    await tx`select pg_advisory_xact_lock(4101,hashtext(${phoneDigest}))`;
    const [prior] = await tx`select *,lease_until > now() as busy,expires_at <= now() as expired,
      next_send_at > now() as cooling,send_window <= now()-interval '1 hour' as new_window
      from desii_private.auth_otp_challenges where phone_digest=${phoneDigest}`;
    if (prior?.busy) throw limited();
    const lease = randomUUID();
    if (phase === 'send') {
      if (prior?.cooling || (prior && !prior.new_window && prior.send_attempts >= 5)) throw limited();
      await reserveSms(tx);
      const challengeId = randomUUID();
      await tx`insert into desii_private.auth_otp_challenges
        (phone_digest,challenge_id,audience,allow_signup,expires_at,send_window,send_attempts,next_send_at,lease,lease_until)
        values (${phoneDigest},${challengeId},${String(body.audience)},${body.allowSignup === true},now()+interval '5 minutes',
          ${prior && !prior.new_window ? prior.send_window : new Date()},${prior && !prior.new_window ? prior.send_attempts+1 : 1},
          now()+interval '30 seconds',${lease},now()+interval '30 seconds')
        on conflict(phone_digest) do update set challenge_id=excluded.challenge_id,audience=excluded.audience,
          allow_signup=excluded.allow_signup,expires_at=excluded.expires_at,pending=false,verify_attempts=0,resend_attempts=0,
          send_window=excluded.send_window,send_attempts=excluded.send_attempts,next_send_at=excluded.next_send_at,
          lease=excluded.lease,lease_until=excluded.lease_until`;
      return { challengeId, lease, audience: String(body.audience), allowSignup: body.allowSignup === true };
    }
    if (!prior || prior.challenge_id !== body.challengeId || !prior.pending || prior.expired) throw expired();
    if (phase === 'verify') {
      if (prior.verify_attempts >= 5) throw limited();
      await tx`update desii_private.auth_otp_challenges set verify_attempts=verify_attempts+1,
        lease=${lease},lease_until=now()+interval '30 seconds' where phone_digest=${phoneDigest}`;
    } else {
      if (prior.cooling || prior.resend_attempts >= 2 || prior.verify_attempts >= 5 || (!prior.new_window && prior.send_attempts >= 5)) throw limited();
      await reserveSms(tx);
      await tx`update desii_private.auth_otp_challenges set resend_attempts=resend_attempts+1,
        send_attempts=case when ${prior.new_window} then 1 else send_attempts+1 end,
        send_window=case when ${prior.new_window} then now() else send_window end,
        next_send_at=now()+interval '30 seconds',lease=${lease},lease_until=now()+interval '30 seconds'
        where phone_digest=${phoneDigest}`;
    }
    return { challengeId: prior.challenge_id as string, lease, audience: prior.audience as string, allowSignup: prior.allow_signup === true };
  });
}

async function complete(phase: Phase, phoneDigest: string, lease: string, result: string) {
  const rows = await sql!`update desii_private.auth_otp_challenges
    set lease_until=now(), pending=case
      when ${phase}='send' then ${result}='success'
      when ${phase}='verify' and ${result} in ('success','expired') then false else pending end
    where phone_digest=${phoneDigest} and lease=${lease} and lease_until>now() and expires_at>now()
    returning challenge_id`;
  return rows.length === 1;
}

function getCode(error: unknown) { return (error as { code?: string })?.code; }

async function accountForPhone(phone: string, audience: string, allowSignup: boolean, displayName?: string) {
  const auth = getAuth(firebase());
  let user: UserRecord;
  try { user = await auth.getUserByPhoneNumber(phone); }
  catch (error) {
    if (getCode(error) !== 'auth/user-not-found') throw error;
    if (audience === 'staff' || !allowSignup) throw new Failure(403, 'This account is unavailable. Check your login option.');
    try { user = await auth.createUser({ phoneNumber: phone, ...(displayName ? { displayName } : {}) }); }
    catch (error) {
      if (getCode(error) !== 'auth/phone-number-already-exists') throw error;
      user = await auth.getUserByPhoneNumber(phone);
    }
  }
  if (user.disabled || user.phoneNumber !== phone || user.multiFactor?.enrolledFactors.length) {
    throw new Failure(403, 'This account needs its configured sign-in method.');
  }
  if (audience === 'staff') {
    const [member] = await sql!`select 1 from public.shop_members where shop_id='desi-bites-cafe'
      and uid=${user.uid} and active and role in ('owner','delivery') limit 1`;
    if (!member) throw new Failure(403, 'This account has no active shop access.');
  }
  return user.uid;
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const allowedOrigin = Deno.env.get('DESII_AUTH_WEB_ORIGIN');
  if (origin && (!allowedOrigin || origin !== allowedOrigin)) return new Response(null, { status: 403 });
  const headers = {
    'Cache-Control': 'no-store',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Access-Control-Allow-Headers': 'apikey,authorization,content-type,x-firebase-appcheck',
      'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' } : {}),
  };
  const json = (body: unknown, status = 200) => Response.json(body, { status, headers });
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (request.method !== 'POST') return json({ message: 'Use POST.' }, 405);
  try {
    const attestation = request.headers.get('x-firebase-appcheck');
    if (!attestation || attestation.length > 8192) throw new Failure(401, 'App verification is required.');
    if (!sql) throw unavailable();
    const app = firebase();
    try { await getAppCheck(app).verifyToken(attestation); }
    catch { throw new Failure(401, 'App verification failed. Reopen the registered app.'); }
    if (Number(request.headers.get('content-length')) > 2048) throw invalid();
    const raw = await request.text();
    if (raw.length > 2048) throw invalid();
    let body;
    try { body = JSON.parse(raw); } catch { throw invalid(); }
    if (!body || typeof body !== 'object' || Array.isArray(body)) throw invalid();
    if (body.action === 'provision') {
      const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
      if (!token || token.length > 8192) throw new Failure(401, 'Sign in first.');
      let identity;
      try { identity = await getAuth(app).verifyIdToken(token, true); }
      catch { throw new Failure(401, 'Sign in again to verify your account.'); }
      if (identity.firebase.sign_in_provider === 'anonymous') throw new Failure(403, 'Sign in with a verified account.');
      await sql.begin(tx => ensureRole(tx, identity.uid));
      return json({ provisioned: true });
    }
    const phase = body.action as Phase;
    if (!['send','resend','verify'].includes(phase) || typeof body.phoneNumber !== 'string'
      || !/^\+91[6-9][0-9]{9}$/.test(body.phoneNumber)) throw invalid();
    if (phase === 'send') {
      if (!['customer','staff'].includes(body.audience) || typeof body.allowSignup !== 'boolean'
        || (body.audience === 'staff' && body.allowSignup)) throw invalid();
    } else if (typeof body.challengeId !== 'string' || !idPattern.test(body.challengeId)) throw invalid();
    if (phase === 'verify' && (typeof body.code !== 'string' || !/^[0-9]{6}$/.test(body.code)
      || (body.displayName !== undefined && (typeof body.displayName !== 'string' || body.displayName.trim().length > 80)))) throw invalid('Enter the complete six-digit code.');
    const authKey = Deno.env.get('MSG91_AUTH_KEY'), template = Deno.env.get('MSG91_OTP_TEMPLATE_ID');
    const digestKey = Deno.env.get('DESII_OTP_DIGEST_KEY');
    if (!authKey || !template || !digestKey || digestKey.length < 32) throw unavailable();
    const phoneDigest = createHmac('sha256', digestKey).update(body.phoneNumber).digest('hex');
    const reservation = await reserve(phase, phoneDigest, body);
    let result;
    try { result = await msg91(phase, body.phoneNumber, authKey, template, body.code); }
    catch (error) { await complete(phase, phoneDigest, reservation.lease, 'unavailable'); throw error; }
    if (!await complete(phase, phoneDigest, reservation.lease, result)) throw expired();
    if (result === 'expired') throw expired();
    if (result !== 'success') throw invalid('That code is incorrect. Please try again.');
    if (phase === 'send') return json({ challengeId: reservation.challengeId, expiresInSeconds: 300, resendAfterSeconds: 30 });
    if (phase === 'resend') return json({ resent: true, resendAfterSeconds: 30 });
    const uid = await accountForPhone(body.phoneNumber, reservation.audience, reservation.allowSignup, body.displayName?.trim());
    await sql.begin(tx => ensureRole(tx, uid));
    return json({ customToken: await getAuth(app).createCustomToken(uid) });
  } catch (error) {
    if (error instanceof Failure) return json({ message: error.message }, error.status);
    console.error('Desii Firebase authentication operation failed.');
    return json({ message: 'Sign-in is temporarily unavailable.' }, 503);
  }
});
