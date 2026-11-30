import { createHmac } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Auth } from 'firebase-admin/auth';
import { normalizeIndianPhone } from '../../src/services/authValidation.ts';

export const CUSTOMER_OTP_TTL_MS = 5 * 60_000;
export const CUSTOMER_OTP_COOLDOWN_MS = 30_000;
const HOUR_MS = 60 * 60_000;
const MAX_SENDS_PER_PHONE_HOUR = 5;
const MAX_SENDS_PER_IP_HOUR = 20;
const MAX_VERIFY_ATTEMPTS = 5;
const MAX_RESENDS = 2;
const MSG91_BASE = 'https://control.msg91.com/api/v5/otp';

type Msg91 = {
  send(phone: string, authKey: string, templateId: string): Promise<void>;
  verify(phone: string, code: string, authKey: string): Promise<'success' | 'invalid' | 'expired'>;
  resend(phone: string, authKey: string): Promise<void>;
};
type AdminUsers = Pick<Auth, 'getUserByPhoneNumber' | 'createUser' | 'createCustomToken'>;
type Request = { data?: unknown; auth?: unknown; rawRequest?: { ip?: string } };
type Secrets = { authKey: string; templateId: string };

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpsError('invalid-argument', 'Invalid OTP request.');
  return value as Record<string, unknown>;
}
function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{20,128}$/.test(value)) throw new HttpsError('invalid-argument', 'Invalid OTP session. Request a new code.');
  return value;
}
function safeIp(request: Request) {
  const value = request.rawRequest?.ip;
  return typeof value === 'string' && value.length <= 128 ? value : 'unknown';
}
function digest(secret: string, value: string) { return createHmac('sha256', secret).update(value).digest('hex'); }
function isExpired(value: unknown, now: Timestamp) { return !(value instanceof Timestamp) || value.toMillis() <= now.toMillis(); }
function providerPayload(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

async function msg91Json(url: URL, authKey: string, method: 'GET' | 'POST', fetcher: typeof fetch): Promise<Record<string, unknown>> {
  let response: Response;
  try {
    response = await fetcher(url, { method, headers: { authkey: authKey, 'content-type': 'application/json' }, ...(method === 'POST' ? { body: '{}' } : {}), signal: AbortSignal.timeout(10_000) });
  } catch { throw new HttpsError('unavailable', 'SMS verification is temporarily unavailable. Try again later.'); }
  let payload: Record<string, unknown> | null = null;
  try { payload = providerPayload(await response.json()); } catch { /* handled as an unavailable provider response below */ }
  if (!response.ok || !payload) throw new HttpsError('unavailable', 'SMS verification is temporarily unavailable. Try again later.');
  return payload;
}

export function createMsg91Client(fetcher: typeof fetch = fetch): Msg91 {
  return {
    async send(phone, authKey, templateId) {
      const url = new URL(MSG91_BASE);
      url.searchParams.set('mobile', phone);
      url.searchParams.set('template_id', templateId);
      url.searchParams.set('otp_length', '6');
      url.searchParams.set('otp_expiry', '5');
      const result = await msg91Json(url, authKey, 'POST', fetcher);
      if (result.type !== 'success' || typeof result.request_id !== 'string' || !result.request_id) throw new HttpsError('unavailable', 'SMS verification could not be started. Check your number and try again.');
    },
    async verify(phone, code, authKey) {
      const url = new URL(`${MSG91_BASE}/verify`);
      url.searchParams.set('mobile', phone); url.searchParams.set('otp', code);
      const result = await msg91Json(url, authKey, 'GET', fetcher);
      if (result.type === 'success') return 'success';
      const message = typeof result.message === 'string' ? result.message.toLowerCase() : '';
      return message.includes('expir') ? 'expired' : 'invalid';
    },
    async resend(phone, authKey) {
      const url = new URL(`${MSG91_BASE}/retry`);
      // MSG91's template OTP resend API requires authkey in its query string.
      // The URL is never logged or returned to the app.
      url.searchParams.set('authkey', authKey); url.searchParams.set('retrytype', 'text'); url.searchParams.set('mobile', phone);
      const result = await msg91Json(url, authKey, 'GET', fetcher);
      if (result.type !== 'success') throw new HttpsError('unavailable', 'The code could not be resent. Please try again later.');
    },
  };
}

export function createCustomerOtpHandlers(options: {
  db: Firestore; auth: AdminUsers; secrets: () => Secrets; msg91?: Msg91; now?: () => Timestamp;
  prepareAccount?: (uid: string) => Promise<void>;
}) {
  const { db, auth } = options;
  const now = options.now ?? (() => Timestamp.now());
  const provider = options.msg91 ?? createMsg91Client();
  const rateRef = (key: string) => db.doc(`customerOtpRateLimits/${key}`);
  const challengeRef = (challengeId: string) => db.doc(`customerOtpChallenges/${challengeId}`);

  async function reserveSend(phoneKey: string, ipKey: string) {
    const at = now(), phoneRate = rateRef(`phone-${phoneKey}`), ipRate = rateRef(`ip-${ipKey}`);
    await db.runTransaction(async tx => {
      const [phoneDoc, ipDoc] = await Promise.all([tx.get(phoneRate), tx.get(ipRate)]);
      const phone = phoneDoc.data() ?? {}, ip = ipDoc.data() ?? {};
      const phoneWindow = phone.windowStart instanceof Timestamp && at.toMillis() - phone.windowStart.toMillis() < HOUR_MS;
      const ipWindow = ip.windowStart instanceof Timestamp && at.toMillis() - ip.windowStart.toMillis() < HOUR_MS;
      if (phone.nextSendAt instanceof Timestamp && phone.nextSendAt.toMillis() > at.toMillis()) throw new HttpsError('resource-exhausted', 'Please wait before requesting another code.');
      if ((phoneWindow ? Number(phone.sendCount) || 0 : 0) >= MAX_SENDS_PER_PHONE_HOUR || (ipWindow ? Number(ip.sendCount) || 0 : 0) >= MAX_SENDS_PER_IP_HOUR) throw new HttpsError('resource-exhausted', 'Too many code requests. Try again later.');
      tx.set(phoneRate, { windowStart: phoneWindow ? phone.windowStart : at, sendCount: (phoneWindow ? Number(phone.sendCount) || 0 : 0) + 1,
        nextSendAt: Timestamp.fromMillis(at.toMillis() + CUSTOMER_OTP_COOLDOWN_MS), latestChallengeId: phone.latestChallengeId ?? null,
        updatedAt: at, expiresAt: Timestamp.fromMillis(at.toMillis() + HOUR_MS) });
      tx.set(ipRate, { windowStart: ipWindow ? ip.windowStart : at, sendCount: (ipWindow ? Number(ip.sendCount) || 0 : 0) + 1,
        updatedAt: at, expiresAt: Timestamp.fromMillis(at.toMillis() + HOUR_MS) });
    });
    return { phoneRate };
  }

  return {
    async send(request: Request) {
      const data = object(request.data);
      if (Object.keys(data).some(key => !['phoneNumber', 'allowSignup', 'displayName'].includes(key))
        || typeof data.allowSignup !== 'boolean'
        || (data.displayName !== undefined && (typeof data.displayName !== 'string' || data.displayName.length > 80))) throw new HttpsError('invalid-argument', 'Invalid OTP request.');
      let phone: string;
      try { phone = normalizeIndianPhone(typeof data.phoneNumber === 'string' ? data.phoneNumber : ''); }
      catch { throw new HttpsError('invalid-argument', 'Enter a valid Indian mobile number.'); }
      const { authKey, templateId } = options.secrets();
      if (!authKey || !templateId) throw new HttpsError('failed-precondition', 'SMS verification is not configured.');
      const phoneKey = digest(authKey, phone), ipKey = digest(authKey, safeIp(request));
      const { phoneRate } = await reserveSend(phoneKey, ipKey);
      const challenge = db.collection('customerOtpChallenges').doc();
      await provider.send(phone, authKey, templateId);
      const at = now();
      await db.runTransaction(async tx => {
        const current = await tx.get(phoneRate);
        const value = current.data() ?? {};
        tx.set(challenge, { phone, phoneKey, allowSignup: data.allowSignup, displayName: typeof data.displayName === 'string' ? data.displayName.trim() : '',
          attempts: 0, resendCount: 0, status: 'pending', createdAt: at, expiresAt: Timestamp.fromMillis(at.toMillis() + CUSTOMER_OTP_TTL_MS) });
        tx.set(phoneRate, { ...value, latestChallengeId: challenge.id, updatedAt: at });
      });
      return { challengeId: challenge.id, expiresInSeconds: CUSTOMER_OTP_TTL_MS / 1000, resendAfterSeconds: CUSTOMER_OTP_COOLDOWN_MS / 1000 };
    },

    async resend(request: Request) {
      const data = object(request.data);
      if (Object.keys(data).some(key => key !== 'challengeId')) throw new HttpsError('invalid-argument', 'Invalid OTP session.');
      const challengeId = id(data.challengeId), ref = challengeRef(challengeId), at = now();
      const { authKey } = options.secrets();
      if (!authKey) throw new HttpsError('failed-precondition', 'SMS verification is not configured.');
      const ipKey = digest(authKey, safeIp(request)), ipRate = rateRef(`ip-${ipKey}`);
      let phone = '', phoneRate: ReturnType<typeof rateRef> | null = null;
      await db.runTransaction(async tx => {
        const [currentDoc, ipDoc] = await Promise.all([tx.get(ref), tx.get(ipRate)]);
        const current = currentDoc.data()!, ip = ipDoc.data() ?? {};
        if (current.status !== 'pending' || isExpired(current.expiresAt, at)) throw new HttpsError('deadline-exceeded', 'This code expired. Request a new code.');
        const key = current.phoneKey;
        if (typeof key !== 'string' || !key) throw new HttpsError('failed-precondition', 'This OTP session is invalid. Request a new code.');
        phoneRate = rateRef(`phone-${key}`);
        const phoneDoc = await tx.get(phoneRate);
        const phoneValue = phoneDoc.data() ?? {};
        if (phoneValue.latestChallengeId !== challengeId) throw new HttpsError('failed-precondition', 'Request a new code to continue.');
        if (phoneValue.nextSendAt instanceof Timestamp && phoneValue.nextSendAt.toMillis() > at.toMillis()) throw new HttpsError('resource-exhausted', 'Please wait before requesting another code.');
        if ((Number(current.resendCount) || 0) >= MAX_RESENDS) throw new HttpsError('resource-exhausted', 'Resend limit reached. Request a new code later.');
        const windowValid = ip.windowStart instanceof Timestamp && at.toMillis() - ip.windowStart.toMillis() < HOUR_MS;
        if ((windowValid ? Number(ip.sendCount) || 0 : 0) >= MAX_SENDS_PER_IP_HOUR) throw new HttpsError('resource-exhausted', 'Too many code requests. Try again later.');
        phone = current.phone as string;
        tx.update(ref, { resendCount: (Number(current.resendCount) || 0) + 1 });
        tx.set(phoneRate, { ...phoneValue, nextSendAt: Timestamp.fromMillis(at.toMillis() + CUSTOMER_OTP_COOLDOWN_MS), updatedAt: at });
        tx.set(ipRate, { ...ip, windowStart: windowValid ? ip.windowStart : at, sendCount: (windowValid ? Number(ip.sendCount) || 0 : 0) + 1,
          updatedAt: at, expiresAt: Timestamp.fromMillis(at.toMillis() + HOUR_MS) });
      });
      await provider.resend(phone, authKey);
      return { resent: true, resendAfterSeconds: CUSTOMER_OTP_COOLDOWN_MS / 1000 };
    },

    async verify(request: Request) {
      const data = object(request.data);
      if (Object.keys(data).some(key => !['challengeId', 'code'].includes(key)) || typeof data.code !== 'string' || !/^\d{6}$/.test(data.code)) throw new HttpsError('invalid-argument', 'Enter the complete six-digit code.');
      const challengeId = id(data.challengeId), ref = challengeRef(challengeId), at = now();
      let challenge: Record<string, unknown> | undefined;
      await db.runTransaction(async tx => {
        const doc = await tx.get(ref);
        if (!doc.exists) throw new HttpsError('not-found', 'OTP session expired. Request a new code.');
        const value = doc.data()!;
        if (value.status === 'locked' || (Number(value.attempts) || 0) >= MAX_VERIFY_ATTEMPTS) throw new HttpsError('resource-exhausted', 'Too many incorrect codes. Request a new code.');
        if (value.status !== 'pending' || isExpired(value.expiresAt, at)) throw new HttpsError('deadline-exceeded', 'This code expired. Request a new code.');
        const phoneDoc = await tx.get(rateRef(`phone-${String(value.phoneKey)}`));
        if (phoneDoc.data()?.latestChallengeId !== challengeId) throw new HttpsError('failed-precondition', 'Request a new code to continue.');
        challenge = value;
        tx.update(ref, { attempts: (Number(value.attempts) || 0) + 1 });
      });
      const state = challenge!;
      const { authKey } = options.secrets();
      if (!authKey) throw new HttpsError('failed-precondition', 'SMS verification is not configured.');
      let result: 'success' | 'invalid' | 'expired';
      try { result = await provider.verify(state.phone as string, data.code, authKey); }
      catch (error) { throw error instanceof HttpsError ? error : new HttpsError('unavailable', 'SMS verification is temporarily unavailable. Try again later.'); }
      if (result !== 'success') {
        const attempts = (Number(state.attempts) || 0) + 1;
        await ref.update({ ...(attempts >= MAX_VERIFY_ATTEMPTS ? { status: 'locked' } : {}) });
        if (result === 'expired') throw new HttpsError('deadline-exceeded', 'This code expired. Request a new code.');
        throw new HttpsError('invalid-argument', 'That code is incorrect. Please try again.');
      }
      let consumed = false;
      await db.runTransaction(async tx => {
        const current = await tx.get(ref), value = current.data();
        if (!value || value.status !== 'pending' || isExpired(value.expiresAt, now())) return;
        const phoneDoc = await tx.get(rateRef(`phone-${String(value.phoneKey)}`));
        if (phoneDoc.data()?.latestChallengeId !== challengeId) return;
        tx.update(ref, { status: 'verified', verifiedAt: now() }); consumed = true;
      });
      if (!consumed) throw new HttpsError('deadline-exceeded', 'This code expired or was already used. Request a new code.');

      let user;
      try { user = await auth.getUserByPhoneNumber(state.phone as string); }
      catch (error) {
        if ((error as { code?: string }).code !== 'auth/user-not-found') throw new HttpsError('unavailable', 'Your account could not be verified right now. Try again later.');
        if (state.allowSignup !== true) throw new HttpsError('failed-precondition', 'No customer account was found. Choose Create an account to sign up.');
        try { user = await auth.createUser({ phoneNumber: state.phone as string, ...(typeof state.displayName === 'string' && state.displayName ? { displayName: state.displayName } : {}) }); }
        catch (createError) {
          if ((createError as { code?: string }).code === 'auth/phone-number-already-exists') {
            try { user = await auth.getUserByPhoneNumber(state.phone as string); }
            catch { throw new HttpsError('unavailable', 'Your account could not be verified right now. Try again later.'); }
          } else throw new HttpsError('unavailable', 'Your account could not be created right now. Try again later.');
        }
      }
      if (user.disabled) throw new HttpsError('permission-denied', 'This account is disabled. Contact support.');
      await options.prepareAccount?.(user.uid);
      const customToken = await auth.createCustomToken(user.uid);
      return { customToken };
    },
  };
}
