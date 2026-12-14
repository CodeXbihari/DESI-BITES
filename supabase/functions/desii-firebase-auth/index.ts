import postgres from 'npm:postgres@3.4.7';
import { cert, initializeApp } from 'npm:firebase-admin@14.5.1/app';
import { getAppCheck } from 'npm:firebase-admin@14.5.1/app-check';
import { getAuth, type UserRecord } from 'npm:firebase-admin@14.5.1/auth';
import { createHmac, randomUUID } from 'node:crypto';
import { msg91Widget } from './msg91-widget.ts';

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
          lease=excluded.lease,lease_until=excluded.lease_until,widget_request_id=null`;
      return { challengeId, lease, audience: String(body.audience), allowSignup: body.allowSignup === true, widgetRequestId: undefined };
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
    return { challengeId: prior.challenge_id as string, lease, audience: prior.audience as string,
      allowSignup: prior.allow_signup === true, widgetRequestId: (prior.widget_request_id as string | null) ?? undefined };
  });
}

async function complete(phase: Phase, phoneDigest: string, lease: string, result: string, requestId?: string) {
  const rows = await sql!`update desii_private.auth_otp_challenges
    set lease_until=now(), widget_request_id=case
      when ${result}='expired' or (${phase}='verify' and ${result}='success') then null
      else coalesce(${requestId ?? null},widget_request_id) end, pending=case
      when ${phase}='send' then ${result}='success'
      when ${result}='expired' or (${phase}='verify' and ${result}='success') then false else pending end
    where phone_digest=${phoneDigest} and lease=${lease} and lease_until>now() and expires_at>now()
    returning challenge_id`;
  return rows.length === 1;
}

function encodeBase64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function decodeBase64Url(value: string) {
  const padded = value.replaceAll('-', '+').replaceAll('_', '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

async function hashPin(pin: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const hash = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 210_000 }, key, 256);
  return { salt: encodeBase64Url(salt), hash: encodeBase64Url(new Uint8Array(hash)) };
}

function matchesHash(left: Uint8Array, right: Uint8Array) {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index];
  return difference === 0;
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
    // Keep only verified-session role provisioning on this legacy endpoint.
    // Email OTP sessions are issued by Firebase Functions; phone/PIN sign-in
    // actions are disabled here.
    if (body.action !== 'provision') throw new Failure(410, 'Phone and PIN sign-in are disabled. Use email OTP.');
    if (body.action === 'adminPinLogin') {
      if (body.shopId !== 'desi-bites-cafe' || typeof body.phoneNumber !== 'string'
        || !/^\+91[6-9][0-9]{9}$/.test(body.phoneNumber)
        || typeof body.pin !== 'string' || !/^\d{6}$/.test(body.pin)) throw invalid('Enter the admin phone number and six-digit PIN.');
      const expectedPhone = Deno.env.get('DESII_ADMIN_PIN_PHONE');
      const pinSalt = Deno.env.get('DESII_ADMIN_PIN_SALT');
      const pinHash = Deno.env.get('DESII_ADMIN_PIN_HASH');
      if (!expectedPhone || !pinSalt || !pinHash || expectedPhone !== body.phoneNumber) throw new Failure(401, 'Phone number or PIN is incorrect.');
      const [lockout] = await sql`select locked_until>now() as locked from desii_private.admin_pin_login_attempts where phone_number=${body.phoneNumber}`;
      if (lockout?.locked) throw limited();
      const digest = await hashPin(body.pin, decodeBase64Url(pinSalt));
      if (!matchesHash(decodeBase64Url(digest.hash), decodeBase64Url(pinHash))) {
        const [attempt] = await sql`insert into desii_private.admin_pin_login_attempts(phone_number,failed_attempts,window_started)
          values(${body.phoneNumber},1,now()) on conflict(phone_number) do update set
          failed_attempts=case when admin_pin_login_attempts.window_started<=now()-interval '15 minutes' then 1 else admin_pin_login_attempts.failed_attempts+1 end,
          window_started=case when admin_pin_login_attempts.window_started<=now()-interval '15 minutes' then now() else admin_pin_login_attempts.window_started end,
          locked_until=case when (case when admin_pin_login_attempts.window_started<=now()-interval '15 minutes' then 1 else admin_pin_login_attempts.failed_attempts+1 end)>=5 then now()+interval '15 minutes' else admin_pin_login_attempts.locked_until end
          where admin_pin_login_attempts.locked_until is null or admin_pin_login_attempts.locked_until<=now() returning failed_attempts`;
        if (!attempt) throw limited();
        throw new Failure(401, 'Phone number or PIN is incorrect.');
      }
      const auth = getAuth(app);
      const owner = await auth.getUserByPhoneNumber(body.phoneNumber);
      if (owner.disabled) throw new Failure(403, 'This owner account is disabled.');
      const [membership] = await sql`select 1 from public.shop_members where shop_id='desi-bites-cafe'
        and uid=${owner.uid} and active and role='owner'`;
      if (!membership) throw new Failure(403, 'This account has no active owner access.');
      await sql`delete from desii_private.admin_pin_login_attempts where phone_number=${body.phoneNumber}`;
      await sql.begin(tx => ensureRole(tx, owner.uid));
      return json({ customToken: await auth.createCustomToken(owner.uid) });
    }
    if (body.action === 'staffPinManage' || body.action === 'staffPinLogin') {
      if (typeof body.phoneNumber !== 'string' || !/^\+91[6-9][0-9]{9}$/.test(body.phoneNumber)) throw invalid('Enter a valid Indian mobile number.');
      const phone = body.phoneNumber;
      const shopId = body.shopId;
      if (shopId !== 'desi-bites-cafe') throw invalid();
      if (body.action === 'staffPinManage') {
        const token = request.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_.-]+)$/i)?.[1];
        if (!token || token.length > 8192) throw new Failure(401, 'Sign in as the shop owner first.');
        let identity;
        try { identity = await getAuth(app).verifyIdToken(token, true); }
        catch { throw new Failure(401, 'Sign in again to verify your account.'); }
        const [owner] = await sql`select 1 from public.shop_members where shop_id=${shopId} and uid=${identity.uid} and role='owner' and active`;
        if (!owner) throw new Failure(403, 'Active shop owner access required.');
        const operation = body.operation;
        if (operation === 'remove') {
          const [existing] = await sql`select uid from desii_private.delivery_pin_credentials where shop_id=${shopId} and phone_number=${phone}`;
          if (!existing) throw new Failure(404, 'Delivery agent was not found.');
          await sql.begin(async tx => {
            await tx`delete from desii_private.delivery_pin_credentials where shop_id=${shopId} and uid=${existing.uid}`;
            await tx`update public.shop_members set active=false,removed_at=now() where shop_id=${shopId} and uid=${existing.uid} and role='delivery'`;
            await tx`update desii_private.location_shares set active=false,latitude=null,longitude=null,accuracy_m=null,expires_at=now(),updated_at=now() where shop_id=${shopId} and owner_uid=${existing.uid} and kind='delivery' and active`;
          });
          return json({ removed: true });
        }
        if (operation !== 'upsert' || typeof body.pin !== 'string' || !/^\d{6}$/.test(body.pin)
          || typeof body.displayName !== 'string' || body.displayName.trim().length < 2 || body.displayName.trim().length > 80) throw invalid('Enter the agent name and a six-digit PIN.');
        const fingerprintKey = Deno.env.get('DESII_OTP_DIGEST_KEY');
        if (!fingerprintKey || fingerprintKey.length < 32) throw unavailable();
        let account: UserRecord;
        try { account = await getAuth(app).getUserByPhoneNumber(phone); }
        catch (error) {
          if (getCode(error) !== 'auth/user-not-found') throw error;
          account = await getAuth(app).createUser({ phoneNumber: phone, displayName: body.displayName.trim() });
        }
        if (account.disabled || account.uid === identity.uid) throw new Failure(409, 'This phone number cannot be used for delivery access.');
        const [conflictingRole] = await sql`select role from public.shop_members where shop_id=${shopId} and uid=${account.uid} and role<>'delivery'`;
        if (conflictingRole) throw new Failure(409, 'This account already has a different role for the shop.');
        const salt = crypto.getRandomValues(new Uint8Array(16));
        const encoded = await hashPin(body.pin, salt);
        const pinFingerprint = createHmac('sha256', fingerprintKey).update(`delivery-pin:${body.pin}`).digest('hex');
        const [pinOwner] = await sql`select uid from desii_private.delivery_pin_credentials where shop_id=${shopId} and pin_fingerprint=${pinFingerprint} and uid<>${account.uid}`;
        if (pinOwner) throw new Failure(409, 'Choose a PIN that is unique to this delivery agent.');
        await sql.begin(async tx => {
          await tx`insert into public.accounts(uid) values(${account.uid}) on conflict(uid) do nothing`;
          await tx`insert into desii_private.firebase_phone_accounts(uid,phone_number,observed_at) values(${account.uid},${phone},now()) on conflict(uid) do update set phone_number=excluded.phone_number,observed_at=excluded.observed_at`;
          await tx`insert into public.shop_members(shop_id,uid,role,active,granted_by,granted_at,removed_at)
            values(${shopId},${account.uid},'delivery',true,${identity.uid},now(),null)
            on conflict(shop_id,uid) do update set active=true,granted_by=excluded.granted_by,granted_at=excluded.granted_at,removed_at=null
            where shop_members.role='delivery'`;
          await tx`insert into desii_private.staff_contacts(shop_id,uid,display_name,phone_number)
            values(${shopId},${account.uid},${body.displayName.trim()},${phone})
            on conflict(shop_id,uid) do update set display_name=excluded.display_name,phone_number=excluded.phone_number`;
          await tx`insert into desii_private.delivery_pin_credentials(shop_id,uid,phone_number,pin_salt,pin_hash,pin_fingerprint)
            values(${shopId},${account.uid},${phone},${encoded.salt},${encoded.hash},${pinFingerprint})
            on conflict(shop_id,uid) do update set phone_number=excluded.phone_number,pin_salt=excluded.pin_salt,pin_hash=excluded.pin_hash,
              pin_fingerprint=excluded.pin_fingerprint,failed_attempts=0,locked_until=null,updated_at=now()`;
        });
        await sql.begin(tx => ensureRole(tx, account.uid));
        return json({ uid: account.uid, displayName: body.displayName.trim(), phoneNumber: phone, active: true });
      }
      if (typeof body.pin !== 'string' || !/^\d{6}$/.test(body.pin)) throw invalid('Enter the six-digit delivery PIN.');
      const credential = await sql.begin(async tx => {
        const [row] = await tx`select c.uid,c.pin_salt,c.pin_hash,c.failed_attempts,c.window_started,c.locked_until,
            m.active,m.role,m.removed_at
          from desii_private.delivery_pin_credentials c join public.shop_members m on m.shop_id=c.shop_id and m.uid=c.uid
          where c.shop_id=${shopId} and c.phone_number=${phone} for update of c`;
        if (!row || row.role !== 'delivery' || !row.active || row.removed_at || (row.locked_until && row.locked_until > new Date())) return null;
        const supplied = await hashPin(body.pin, decodeBase64Url(row.pin_salt));
        if (!matchesHash(decodeBase64Url(supplied.hash), decodeBase64Url(row.pin_hash))) {
          await tx`update desii_private.delivery_pin_credentials set
            failed_attempts=case when window_started<=now()-interval '15 minutes' then 1 else failed_attempts+1 end,
            window_started=case when window_started<=now()-interval '15 minutes' then now() else window_started end,
            locked_until=case when (case when window_started<=now()-interval '15 minutes' then 1 else failed_attempts+1 end)>=5 then now()+interval '15 minutes' else locked_until end
            where shop_id=${shopId} and uid=${row.uid}`;
          return null;
        }
        await tx`update desii_private.delivery_pin_credentials set failed_attempts=0,locked_until=null,window_started=now() where shop_id=${shopId} and uid=${row.uid}`;
        return row;
      });
      if (!credential) throw new Failure(401, 'Phone number or PIN is incorrect, or this account is inactive.');
      const agent = await getAuth(app).getUser(credential.uid);
      if (agent.disabled || agent.phoneNumber !== phone) throw new Failure(403, 'This delivery account is unavailable. Contact the shop owner.');
      await sql.begin(tx => ensureRole(tx, agent.uid));
      return json({ customToken: await getAuth(app).createCustomToken(agent.uid) });
    }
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
    const widgetId = Deno.env.get('MSG91_WIDGET_ID')?.trim();
    const tokenAuth = Deno.env.get('MSG91_WIDGET_TOKEN_AUTH')?.trim();
    const digestKey = Deno.env.get('DESII_OTP_DIGEST_KEY');
    if (!authKey || (!widgetId && (!template || tokenAuth)) || !digestKey || digestKey.length < 32) throw unavailable();
    const phoneDigest = createHmac('sha256', digestKey).update(body.phoneNumber).digest('hex');
    const reservation = await reserve(phase, phoneDigest, body);
    let result: string;
    let requestId: string | undefined;
    try {
      if (phase !== 'send' && Boolean(widgetId) !== Boolean(reservation.widgetRequestId)) {
        result = 'expired';
      } else if (widgetId) {
        const widget = await msg91Widget({ widgetId, authKey, tokenAuth }, phase, body.phoneNumber,
          reservation.widgetRequestId, body.code);
        result = widget.status;
        requestId = widget.requestId;
      } else {
        result = await msg91(phase, body.phoneNumber, authKey, template!, body.code);
      }
    } catch {
      await complete(phase, phoneDigest, reservation.lease, 'unavailable');
      throw providerFailure();
    }
    if (!await complete(phase, phoneDigest, reservation.lease, result, requestId)) throw expired();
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
