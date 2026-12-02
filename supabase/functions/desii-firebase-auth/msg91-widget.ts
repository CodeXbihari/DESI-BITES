type Phase = 'send' | 'resend' | 'verify';
type Config = { widgetId: string; authKey: string; tokenAuth?: string };
type Result = { status: 'success' | 'invalid' | 'expired'; requestId?: string };

const endpoints = { send: 'sendOtp', resend: 'retryOtp', verify: 'verifyOtp' };
const baseUrl = 'https://api.msg91.com/api/v5/widget/';

async function post(endpoint: string, body: object, authKey?: string) {
  const response = await fetch(baseUrl + endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(authKey ? { authkey: authKey } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
    redirect: 'error',
  });
  const result = await response.json();
  return { status: response.status, ok: response.ok, type: result?.type, message: result?.message };
}

export async function msg91Widget(
  config: Config, phase: Phase, phone: string, requestId?: string, code?: string,
): Promise<Result> {
  if (phase !== 'send' && !requestId) return { status: 'expired' };
  const identifier = phone.slice(1);
  const result = await post(endpoints[phase], {
    widgetId: config.widgetId,
    ...(config.tokenAuth ? { tokenAuth: config.tokenAuth } : {}),
    ...(phase === 'send' ? { identifier } : { reqId: requestId }),
    ...(phase === 'verify' ? { otp: code } : {}),
  }, config.tokenAuth ? undefined : config.authKey);
  if (!result.ok || result.type !== 'success' || typeof result.message !== 'string') {
    if ((result.ok || result.status === 400) && result.type === 'error' && typeof result.message === 'string') {
      if (/expir|already verifi/i.test(result.message)) return { status: 'expired' };
      if (phase === 'verify' && /invalid otp|otp (?:does not match|not match|mismatch)|incorrect otp|wrong otp/i.test(result.message)) {
        return { status: 'invalid' };
      }
    }
    throw new Error('MSG91 Widget request failed.');
  }
  if (phase !== 'verify') {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(result.message)) throw new Error('MSG91 returned an invalid request ID.');
    return { status: 'success', requestId: result.message };
  }

  if (!result.message || result.message.length > 8192) throw new Error('MSG91 returned an invalid access token.');
  const verified = await post('verifyAccessToken', { 'access-token': result.message }, config.authKey);
  if (!verified.ok || verified.type !== 'success'
    || (verified.message !== identifier && verified.message !== phone)) {
    throw new Error('MSG91 could not confirm the verified phone number.');
  }
  return { status: 'success' };
}
