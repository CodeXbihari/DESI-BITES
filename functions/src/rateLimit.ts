import { createHash } from 'node:crypto';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import { HttpsError } from 'firebase-functions/v2/https';

export type RateLimitPolicy = { limit: number; windowMs: number; cooldownMs: number };
const POLICIES: Record<string, RateLimitPolicy> = {
  customerQuote: { limit: 20, windowMs: 60_000, cooldownMs: 1_000 },
  customerOrder: { limit: 12, windowMs: 60_000, cooldownMs: 1_000 },
  paymentCreate: { limit: 5, windowMs: 60_000, cooldownMs: 5_000 },
  paymentVerify: { limit: 20, windowMs: 60_000, cooldownMs: 1_000 },
  paymentRefund: { limit: 10, windowMs: 60_000, cooldownMs: 2_000 },
  admin: { limit: 120, windowMs: 60_000, cooldownMs: 100 },
  staff: { limit: 120, windowMs: 60_000, cooldownMs: 100 },
  location: { limit: 120, windowMs: 60_000, cooldownMs: 250 },
};

/** Per-authenticated-user fixed-window throttling. Failure to check the limit
 * fails closed, and only a hashed identity/scope is stored. */
export async function enforceRateLimit(db: Firestore, uid: string | undefined, scope: keyof typeof POLICIES): Promise<void> {
  if (!uid) throw new HttpsError('unauthenticated', 'Sign in before continuing.');
  const policy = POLICIES[scope];
  const docId = createHash('sha256').update(uid).update('\0').update(scope).digest('hex');
  const ref = db.doc(`serverRateLimits/${docId}`), now = Date.now();
  try {
    await db.runTransaction(async tx => {
      const snapshot = await tx.get(ref), previous = snapshot.exists ? snapshot.data() as Record<string, unknown> : null;
      let startedAt = now, count = 0;
      if (previous) {
        const start = previous.windowStartedAtMs, priorCount = previous.count, last = previous.lastRequestAtMs;
        if (!Number.isSafeInteger(start) || !Number.isSafeInteger(priorCount) || !Number.isSafeInteger(last)
          || (priorCount as number) < 1 || (priorCount as number) > policy.limit) throw new Error('invalid_rate_state');
        if (now < (last as number) + policy.cooldownMs) throw new HttpsError('resource-exhausted', 'Please wait before retrying.');
        if (now < (start as number) + policy.windowMs) { startedAt = start as number; count = priorCount as number; }
      }
      if (count >= policy.limit) throw new HttpsError('resource-exhausted', 'Too many requests. Try again later.');
      tx.set(ref, { windowStartedAtMs: startedAt, count: count + 1, lastRequestAtMs: now,
        expiresAt: Timestamp.fromMillis(now + policy.windowMs * 2) });
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('unavailable', 'Request safety checks are temporarily unavailable. Retry later.');
  }
}
