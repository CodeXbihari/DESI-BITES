type Claim = 'send' | 'sent' | 'blocked';
export interface HookStore {
  claim(eventId: string, payloadHash: string, phoneHash: string): Promise<Claim>;
  finish(eventId: string, status: 'sent' | 'uncertain'): Promise<void>;
}
export interface HookConfig { hookSecret: string; authKey: string; templateId: string; phoneDigestKey: string }
const bytes = (value: string) => new TextEncoder().encode(value);
function unbase64(value: string) { return Uint8Array.from(atob(value), c => c.charCodeAt(0)); }
async function hmac(key: Uint8Array, value: string) {
  const k = await crypto.subtle.importKey('raw', new Uint8Array(key).buffer, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, bytes(value)));
}
function same(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let difference = 0; for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i];
  return difference === 0;
}
const hex = (value: Uint8Array) => [...value].map(x => x.toString(16).padStart(2,'0')).join('');
export async function verifyHook(request: Request, raw: string, secret: string, now = Date.now()) {
  const eventId = request.headers.get('webhook-id') ?? '';
  const timestamp = request.headers.get('webhook-timestamp') ?? '';
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(eventId) || !/^\d{10}$/.test(timestamp)
    || Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  try {
    const key = unbase64(secret.replace(/^v1,whsec_/, '').replace(/^whsec_/, ''));
    if (key.length < 32) return false;
    const expected = await hmac(key, `${eventId}.${timestamp}.${raw}`);
    for (const signature of (request.headers.get('webhook-signature') ?? '').split(' ')) {
      if (signature.startsWith('v1,') && same(expected, unbase64(signature.slice(3)))) return true;
    }
  } catch { return false; }
  return false;
}

export function createSendSmsHandler(config: HookConfig, store: HookStore, fetcher: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    const failure = (status: number) => Response.json({ error: { message: 'SMS delivery could not be completed.' } }, { status });
    if (request.method !== 'POST') return failure(405);
    if (Number(request.headers.get('content-length')) > 20_480) return failure(413);
    try {
      if (!config.hookSecret) return failure(503);
      const reader = request.body?.getReader();
      if (!reader) return failure(400);
      const chunks: Uint8Array[] = []; let size = 0;
      for (;;) {
        const { value, done } = await reader.read(); if (done) break;
        size += value.byteLength;
        if (size > 20_480) { await reader.cancel(); return failure(413); }
        chunks.push(value);
      }
      const combined = new Uint8Array(size); let offset = 0;
      for (const chunk of chunks) { combined.set(chunk, offset); offset += chunk.length; }
      const raw = new TextDecoder().decode(combined);
      if (!await verifyHook(request, raw, config.hookSecret)) return failure(401);
      if (!config.authKey || !config.templateId || config.phoneDigestKey.length < 32) return failure(503);
      const event = JSON.parse(raw);
      const phone = typeof event.user?.phone === 'string' ? event.user.phone.replace(/^\+/, '') : '';
      const otp = event.sms?.otp;
      if (!/^91[6-9]\d{9}$/.test(phone) || typeof otp !== 'string' || !/^\d{6}$/.test(otp)) return failure(400);
      const eventId = request.headers.get('webhook-id')!;
      const payloadHash = hex(await hmac(bytes(config.phoneDigestKey), `hook:${raw}`));
      const phoneHash = hex(await hmac(bytes(config.phoneDigestKey), `phone:${phone}`));
      const claimed = await store.claim(eventId, payloadHash, phoneHash);
      if (claimed === 'sent') return Response.json({});
      if (claimed !== 'send') return failure(429);
      try {
        // MSG91 receives Supabase's OTP. Supabase Auth remains its verifier.
        // Never log this URL, the raw hook body, OTP or provider response.
        const url = new URL('https://control.msg91.com/api/v5/otp');
        url.searchParams.set('template_id', config.templateId);
        url.searchParams.set('mobile', phone);
        url.searchParams.set('otp', otp);
        url.searchParams.set('otp_length', '6');
        const response = await fetcher(url, { method: 'POST', redirect: 'error',
          headers: { authkey: config.authKey, 'Content-Type': 'application/json' },
          body: '{}', signal: AbortSignal.timeout(9000) });
        const result = await response.json();
        if (!response.ok || result?.type !== 'success' || typeof result.request_id !== 'string') throw new Error('delivery failed');
        await store.finish(eventId, 'sent');
        return Response.json({});
      } catch {
        // A timeout can happen after the provider accepted the SMS. Never
        // blindly resend the same hook event and risk duplicate messages.
        await store.finish(eventId, 'uncertain');
        return failure(502);
      }
    } catch { return failure(503); }
  };
}
