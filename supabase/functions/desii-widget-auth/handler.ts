import { msg91Widget } from '../_shared/msg91-widget.ts';

export class AuthFailure extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status=status; }
}
export type Phase = 'send' | 'resend' | 'verify';
export interface Reservation { challengeId: string; lease: string; allowSignup: boolean; widgetRequestId?: string }
export interface WidgetStore {
  reserve(phase: Phase, digest: string, body: Record<string, unknown>): Promise<Reservation>;
  complete(phase: Phase, digest: string, lease: string, result: string, requestId?: string): Promise<boolean>;
}
export interface WidgetConfig { authKey: string; widgetId: string; tokenAuth?: string; digestKey: string; smsEnabled: boolean; webOrigin?: string; testPhoneDigest?: string }
export interface IssuedSession { access_token: string; refresh_token: string }
export async function digestPhone(key: string, phone: string) {
  const secret=await crypto.subtle.importKey('raw',new TextEncoder().encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest=await crypto.subtle.sign('HMAC',secret,new TextEncoder().encode('widget-phone:'+phone));
  return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join('');
}
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function createWidgetAuthHandler(config: WidgetConfig, store: WidgetStore,
  issueSession: (phone: string, allowSignup: boolean)=>Promise<IssuedSession>, provider=msg91Widget,
  loginAccountExists: (phone:string)=>Promise<boolean> = async()=>true) {
  return async(request: Request): Promise<Response> => {
    const origin=request.headers.get('origin');
    const headers: Record<string,string>={'Cache-Control':'no-store','Vary':'Origin'};
    if(origin && origin!==config.webOrigin) return Response.json({message:'Origin is not allowed.'},{status:403,headers});
    if(origin) Object.assign(headers,{'Access-Control-Allow-Origin':origin,
      'Access-Control-Allow-Headers':'apikey,authorization,content-type,x-client-info',
      'Access-Control-Allow-Methods':'POST, OPTIONS'});
    const json=(value:unknown,status=200)=>Response.json(value,{status,headers});
    if(request.method==='OPTIONS')return new Response(null,{status:204,headers});
    if(request.method!=='POST')return json({message:'Use POST.'},405);
    try {
      const reader=request.body?.getReader(); if(!reader)throw new AuthFailure(400,'Invalid sign-in request.');
      let raw='';let size=0;const decoder=new TextDecoder();
      for(;;){const {value,done}=await reader.read();if(done)break;size+=value.byteLength;
        if(size>4096){await reader.cancel();throw new AuthFailure(413,'Request too large.');}raw+=decoder.decode(value,{stream:true});}
      raw+=decoder.decode();
      let body:Record<string,unknown>;try{body=JSON.parse(raw);}catch{throw new AuthFailure(400,'Invalid sign-in request.');}
      if(!body||Array.isArray(body)||typeof body!=='object')throw new AuthFailure(400,'Invalid sign-in request.');
      const phase=body.phase;
      if(!['send','resend','verify'].includes(String(phase)) || typeof body.phoneNumber!=='string'
        || !/^\+91[6-9][0-9]{9}$/.test(body.phoneNumber))throw new AuthFailure(400,'Invalid sign-in request.');
      if(phase==='send' && typeof body.allowSignup!=='boolean')throw new AuthFailure(400,'Invalid sign-in request.');
      if(phase!=='send' && (typeof body.challengeId!=='string'||!idPattern.test(body.challengeId)))throw new AuthFailure(400,'Invalid verification session.');
      if(phase==='verify' && (typeof body.code!=='string'||!/^\d{6}$/.test(body.code)))throw new AuthFailure(400,'Enter the six-digit code.');
      // Separate approval is required before any real provider call.
      if(!config.smsEnabled || !config.authKey || !config.widgetId || config.digestKey.length<32)
        throw new AuthFailure(503,'Staging SMS testing is not enabled yet.');
      const phone=body.phoneNumber;
      const digest=await digestPhone(config.digestKey,phone);
      if(!config.testPhoneDigest || config.testPhoneDigest!==digest)
        throw new AuthFailure(403,'This number is not authorized for staging SMS testing.');
      // Avoid spending an OTP for a login number that has never completed this
      // provider bridge. The frontend directs new customers to account creation.
      if(phase==='send' && body.allowSignup===false && !await loginAccountExists(phone))
        throw new AuthFailure(403,'No account was found. Choose Create an account first.');
      const reservation=await store.reserve(phase as Phase,digest,body);
      let result;
      try{result=await provider({widgetId:config.widgetId,authKey:config.authKey,tokenAuth:config.tokenAuth},phase as Phase,phone,
        reservation.widgetRequestId,phase==='verify'?body.code as string:undefined);}
      catch {
        // Provider timeouts can mean an SMS was accepted or its token consumed.
        // Invalidate instead of blindly replaying that operation.
        await store.complete(phase as Phase,digest,reservation.lease,'expired');
        throw new AuthFailure(502,'The verification service could not complete the request. Request a new code.');
      }
      const completed=await store.complete(phase as Phase,digest,reservation.lease,result.status,result.requestId);
      if(!completed)throw new AuthFailure(410,'This verification session expired. Request a new code.');
      if(result.status==='invalid')throw new AuthFailure(400,'That code is invalid.');
      if(result.status==='expired')throw new AuthFailure(410,'That code expired or was already used. Request a new code.');
      if(phase!=='verify')return json({challengeId:reservation.challengeId});
      // The provider has independently checked the access token against phone.
      // Consume the challenge before minting a native Auth session.
      const session=await issueSession(phone,reservation.allowSignup);
      return json({session:{access_token:session.access_token,refresh_token:session.refresh_token}});
    }catch(error){
      return json({message:error instanceof AuthFailure?error.message:'Sign-in is temporarily unavailable.'},
        error instanceof AuthFailure?error.status:503);
    }
  };
}
