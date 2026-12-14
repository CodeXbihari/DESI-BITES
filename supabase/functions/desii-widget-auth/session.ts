import { AuthFailure, type IssuedSession } from './handler.ts';
export interface BridgeUser { id:string; phone?:string; phone_confirmed_at?:string; banned_until?:string;
  app_metadata?:Record<string,unknown>; factors?:{status?:string}[] }
export interface SessionBackend {
  find(phone:string):Promise<BridgeUser|null>;
  create(id:string,phone:string,password:string):Promise<BridgeUser>;
  signIn(phone:string,password:string):Promise<IssuedSession>;
}
export const BRIDGE_PROVIDER='desii-msg91-widget-staging-v1';
export async function bridgePassword(secret:string,id:string) {
  if(secret.length<43)throw new Error('Session bridge secret unavailable');
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signed=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode('supabase-widget-session-v1:'+id));
  return 'Aa1!'+Array.from(new Uint8Array(signed),x=>x.toString(16).padStart(2,'0')).join('');
}
// Called only after server-side Widget verification and atomic consumption.
// Uses documented Auth APIs; never fabricates JWTs or returns a password.
export async function issueWidgetSession(phone:string,allowSignup:boolean,secret:string,backend:SessionBackend) {
  let user=await backend.find(phone);
  if(!user){
    if(!allowSignup)throw new AuthFailure(403,'This account is unavailable. Use Create an account first.');
    const id=crypto.randomUUID();
    user=await backend.create(id,phone,await bridgePassword(secret,id));
  }
  if(user.phone?.replace(/^\+/,'')!==phone.slice(1) || !user.phone_confirmed_at
    || user.app_metadata?.desii_auth_bridge!==BRIDGE_PROVIDER
    || (user.banned_until && Date.parse(user.banned_until)>Date.now())
    || user.factors?.some(f=>f.status==='verified'))
    throw new AuthFailure(403,'This account requires its existing sign-in method or an operator review.');
  // Existing passwords/metadata/roles are never overwritten. Accounts created
  // by a different method need an explicitly reviewed identity-linking step.
  return backend.signIn(phone,await bridgePassword(secret,user.id));
}
