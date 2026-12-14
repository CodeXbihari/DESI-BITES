type Phase = 'send' | 'resend' | 'verify';
type Config = { widgetId: string; authKey: string; tokenAuth?: string };
type Result = { status: 'success' | 'invalid' | 'expired'; requestId?: string };

const endpoints = { send: 'sendOtp', resend: 'retryOtp', verify: 'verifyOtp' };
const baseUrl = 'https://api.msg91.com/api/v5/widget/';

// Only these fixed categories may be logged. Never retain provider messages,
// request bodies, OTPs, phone numbers, request IDs or access tokens in errors.
export class WidgetProviderFailure extends Error {
  readonly reason: string;
  readonly httpStatus: number;
  readonly hints: string[];
  readonly messageKind: string;
  constructor(reason: string, httpStatus: number) {
    super('MSG91 Widget request failed.');
    this.reason=reason;this.httpStatus=httpStatus;
    this.hints=[];this.messageKind='unavailable';
  }
}
const diagnosticVocabulary=new Set(('widget sms otp invalid not found active inactive disabled enabled blocked account ' +
  'mobile number identifier country code allowed registered verified verification failed required missing request ' +
  'limit exceeded daily monthly maximum balance insufficient credit credits subscription plan expired ' +
  'sender template dlt entity approved captcha invisible validation authkey key unauthorized permission ' +
  'ip address whitelist whitelisted restricted access error success').split(' '));
function rejection(status: number, message: unknown) {
  const text=typeof message==='string'?message:'';
  const reason=status===429?'provider_rate_limit'
    :status===401||status===403||/authkey|auth key|unauthoriz|invalid key/i.test(text)?'provider_authorization'
    :/captcha|invisible/i.test(text)?'unsupported_widget_setting'
    :/balance|credit|subscription|monthly cap|quota/i.test(text)?'provider_allowance'
    :/template|sender|\bdlt\b/i.test(text)?'provider_sms_configuration'
    :/whitelist|ip address|ip restriction/i.test(text)?'provider_ip_restriction'
    :/widget/i.test(text)?'provider_widget_configuration'
    :/limit|too many/i.test(text)?'provider_rate_limit'
    :'provider_rejected';
  const failure=new WidgetProviderFailure(reason,status);
  // Reconstruct no raw response text: emit only a small fixed vocabulary.
  // Unknown words and all numbers/identifiers are discarded.
  Object.assign(failure,{
    hints:[...new Set((text.toLowerCase().match(/[a-z]+/g)??[]).filter(word=>diagnosticVocabulary.has(word)))].slice(0,16),
    messageKind:message===null?'null':Array.isArray(message)?'array':typeof message,
  });
  return failure;
}

async function post(endpoint: string, body: object, authKey?: string) {
  let response: Response;
  try { response = await fetch(baseUrl + endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(authKey ? { authkey: authKey } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(9000),
    redirect: 'error',
  }); } catch(error) {
    throw new WidgetProviderFailure(error instanceof Error && ['TimeoutError','AbortError'].includes(error.name)
      ?'provider_timeout':'provider_network_failure',0);
  }
  let result;
  try { result=await response.json(); }
  catch { throw new WidgetProviderFailure('provider_invalid_response',response.status); }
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
    throw rejection(result.status,result.message);
  }
  if (phase !== 'verify') {
    if (!/^[A-Za-z0-9_-]{1,256}$/.test(result.message)) throw new WidgetProviderFailure('provider_invalid_request_id',result.status);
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
