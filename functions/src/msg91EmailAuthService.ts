import { createHmac } from 'node:crypto';
import { HttpsError } from 'firebase-functions/v2/https';
import { Timestamp, type Firestore } from 'firebase-admin/firestore';
import type { Auth, UserRecord } from 'firebase-admin/auth';
import { validateMembership } from '../../src/backend/validation.ts';

const BASE='https://api.msg91.com/api/v5/widget/';
const TTL=15*60_000,COOLDOWN=60_000,HOUR=60*60_000,MAX_SENDS=5,MAX_IP_SENDS=20,MAX_VERIFY=5,MAX_RESENDS=2;
type Phase='send'|'resend'|'verify';
type Secrets={authKey:string;widgetId:string;tokenAuth:string;digestKey:string};
type Request={data?:unknown;auth?:{uid:string}|null;rawRequest?:{ip?:string}};
type WidgetResult={status:'success'|'invalid'|'expired';reqId?:string};
type Provider={send(email:string,config:Secrets):Promise<string>;resend(reqId:string,config:Secrets):Promise<string>;
  verify(reqId:string,code:string,email:string,config:Secrets):Promise<'success'|'invalid'|'expired'>};

const error=(code:string,message:string)=>new HttpsError(code as never,message);
function input(v:unknown){if(!v||typeof v!=='object'||Array.isArray(v))throw error('invalid-argument','Invalid verification request.');return v as Record<string,unknown>}
function emailValue(v:unknown){if(typeof v!=='string')throw error('invalid-argument','Enter a valid email address.');const e=v.trim().toLowerCase();if(e.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))throw error('invalid-argument','Enter a valid email address.');return e}
function hash(key:string,value:string){return createHmac('sha256',key).update(value).digest('hex')}
function expired(v:unknown,now:Timestamp){return !(v instanceof Timestamp)||v.toMillis()<=now.toMillis()}
function payload(v:unknown):Record<string,unknown>|null{return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null}
function verifyId(v:unknown){if(typeof v!=='string'||!/^[A-Za-z0-9_-]{20,128}$/.test(v))throw error('invalid-argument','This verification session is invalid. Request a new code.');return v}

export function createMsg91EmailWidget(fetcher:typeof fetch=fetch):Provider{
  async function post(endpoint:string,config:Secrets,body:object){
    let response:Response;try{response=await fetcher(BASE+endpoint,{method:'POST',headers:{'content-type':'application/json',...(endpoint==='verifyAccessToken'?{authkey:config.authKey}:{})},body:JSON.stringify({...body,...(endpoint==='verifyAccessToken'?{}:{tokenAuth:config.tokenAuth})}),signal:AbortSignal.timeout(10_000),redirect:'error'});}catch{throw error('unavailable','Email verification is temporarily unavailable. Try again later.');}
    let result:Record<string,unknown>|null=null;try{result=payload(await response.json())}catch{}
    if(!response.ok||!result||result.type!=='success'){
      const message=typeof result?.message==='string'?result.message.toLowerCase():'';
      if(endpoint==='verifyOtp'&&/expir|already verifi/.test(message))return {type:'expired' as const,message};
      if(endpoint==='verifyOtp'&&/invalid otp|incorrect|wrong otp|mismatch/.test(message))return {type:'invalid' as const,message};
      throw error('unavailable','Email verification is temporarily unavailable. Try again later.');
    }
    return result;
  }
  return {
    async send(email,config){const r=await post('sendOtp',config,{widgetId:config.widgetId,identifier:email});if(typeof r.message!=='string'||!r.message||r.message.length>256)throw error('unavailable','Email verification could not be started. Try again later.');return r.message;},
    async resend(reqId,config){const r=await post('retryOtp',config,{widgetId:config.widgetId,reqId});if(typeof r.message!=='string'||!r.message)throw error('unavailable','Email verification could not be resent. Try again later.');return r.message;},
    async verify(reqId,code,email,config){
      const checked=await post('verifyOtp',config,{widgetId:config.widgetId,reqId,otp:code});
      if(checked.type==='expired')return 'expired';if(checked.type==='invalid')return 'invalid';
      if(typeof checked.message!=='string'||checked.message.length>8192)throw error('unavailable','Email verification could not be completed.');
      const identity=await post('verifyAccessToken',config,{'access-token':checked.message});
      const found=typeof identity.message==='string'?identity.message.toLowerCase():'';
      return found===email?'success':'invalid';
    },
  };
}

export function createCustomerEmailOtpHandlers(options:{db:Firestore;auth:Auth;secrets:()=>Secrets;provider?:Provider;now?:()=>Timestamp;shopId?:string;prepareAccount?:(uid:string)=>Promise<void>}){
  const {db,auth}=options,now=options.now??(()=>Timestamp.now()),provider=options.provider??createMsg91EmailWidget();
  const rate=(key:string)=>db.doc(`customerEmailOtpRateLimits/${key}`),challenge=(id:string)=>db.doc(`customerEmailOtpChallenges/${id}`);
  const config=()=>{const c=options.secrets();if(!c.authKey||!c.widgetId||!c.tokenAuth||c.digestKey.length<32)throw error('failed-precondition','Email verification is not configured yet.');return c;};
  async function reserve(emailHash:string,ipHash:string){const at=now(),emailRef=rate(`email-${emailHash}`),ipRef=rate(`ip-${ipHash}`);await db.runTransaction(async tx=>{
    const [ed,id]=await Promise.all([tx.get(emailRef),tx.get(ipRef)]),e=ed.data()??{},i=id.data()??{};
    const ew=e.windowStart instanceof Timestamp&&at.toMillis()-e.windowStart.toMillis()<HOUR,iw=i.windowStart instanceof Timestamp&&at.toMillis()-i.windowStart.toMillis()<HOUR;
    if(e.nextSendAt instanceof Timestamp&&e.nextSendAt.toMillis()>at.toMillis())throw error('resource-exhausted','Please wait before requesting another code.');
    if((ew?Number(e.sendCount)||0:0)>=MAX_SENDS||(iw?Number(i.sendCount)||0:0)>=MAX_IP_SENDS)throw error('resource-exhausted','Too many code requests. Try again later.');
    tx.set(emailRef,{windowStart:ew?e.windowStart:at,sendCount:(ew?Number(e.sendCount)||0:0)+1,nextSendAt:Timestamp.fromMillis(at.toMillis()+COOLDOWN),updatedAt:at,expiresAt:Timestamp.fromMillis(at.toMillis()+HOUR)});
    tx.set(ipRef,{windowStart:iw?i.windowStart:at,sendCount:(iw?Number(i.sendCount)||0:0)+1,updatedAt:at,expiresAt:Timestamp.fromMillis(at.toMillis()+HOUR)});
  });return {emailRef,ipRef};}
  async function send(request:Request,link=false){
    const d=input(request.data),allowed=link?['email']:['email','allowSignup','displayName','audience'];if(Object.keys(d).some(k=>!allowed.includes(k)))throw error('invalid-argument','Invalid verification request.');
    const email=emailValue(d.email);if(link&&!request.auth?.uid)throw error('unauthenticated','Sign in with your current method before linking an email.');
    if(!link&&(typeof d.allowSignup!=='boolean'||!['customer','staff'].includes(String(d.audience))||(d.audience==='staff'&&d.allowSignup)||(d.displayName!==undefined&&(typeof d.displayName!=='string'||d.displayName.length>80))))throw error('invalid-argument','Invalid verification request.');
    const c=config(),emailHash=hash(c.digestKey,'email:'+email),ipHash=hash(c.digestKey,'ip:'+(request.rawRequest?.ip??'unknown'));
    const {emailRef}=await reserve(emailHash,ipHash);let reqId:string;try{reqId=await provider.send(email,c);}catch{throw error('unavailable','Email verification is temporarily unavailable. Try again later.');}const at=now(),ref=db.collection('customerEmailOtpChallenges').doc();
    await db.runTransaction(async tx=>{const snap=await tx.get(emailRef);tx.create(ref,{email,emailHash,ipHash,reqId,purpose:link?'link':'signin',linkUid:link?request.auth!.uid:null,
      allowSignup:link?false:d.allowSignup===true,audience:link?'customer':String(d.audience),displayName:typeof d.displayName==='string'?d.displayName.trim().slice(0,80):'',
      attempts:0,resendCount:0,status:'pending',createdAt:at,expiresAt:Timestamp.fromMillis(at.toMillis()+TTL)});tx.set(emailRef,{...(snap.data()??{}),latestChallengeId:ref.id,updatedAt:at},{merge:true});});
    return {challengeId:ref.id,expiresInSeconds:TTL/1000,resendAfterSeconds:COOLDOWN/1000};
  }
  async function resend(request:Request){const d=input(request.data);if(Object.keys(d).some(k=>k!=='challengeId'))throw error('invalid-argument','Invalid verification session.');const id=verifyId(d.challengeId),ref=challenge(id),at=now(),c=config();
    let reqId='';await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(!snap.exists)throw error('not-found','This verification session expired. Request a new code.');const x=snap.data()!;
      if(x.status!=='pending'||expired(x.expiresAt,at))throw error('deadline-exceeded','This code expired. Request a new code.');
      if((Number(x.resendCount)||0)>=MAX_RESENDS||(Number(x.attempts)||0)>=MAX_VERIFY)throw error('resource-exhausted','Resend limit reached. Request a new code later.');
      const rateRef=rate(`email-${String(x.emailHash)}`),ipRef=rate(`ip-${String(x.ipHash)}`),r=await tx.get(rateRef),ipSnap=await tx.get(ipRef),v=r.data()??{},ip=ipSnap.data()??{};if(v.latestChallengeId!==id)throw error('failed-precondition','Request a new code to continue.');
      if(v.nextSendAt instanceof Timestamp&&v.nextSendAt.toMillis()>at.toMillis())throw error('resource-exhausted','Please wait before requesting another code.');
      const ipWindow=ip.windowStart instanceof Timestamp&&at.toMillis()-ip.windowStart.toMillis()<HOUR;
      if((ipWindow?Number(ip.sendCount)||0:0)>=MAX_IP_SENDS)throw error('resource-exhausted','Too many code requests. Try again later.');
      reqId=x.reqId as string;tx.update(ref,{resendCount:(Number(x.resendCount)||0)+1});tx.set(rateRef,{...v,nextSendAt:Timestamp.fromMillis(at.toMillis()+COOLDOWN),updatedAt:at},{merge:true});
      tx.set(ipRef,{windowStart:ipWindow?ip.windowStart:at,sendCount:(ipWindow?Number(ip.sendCount)||0:0)+1,updatedAt:at,expiresAt:Timestamp.fromMillis(at.toMillis()+HOUR)},{merge:true});
    });let next:string;try{next=await provider.resend(reqId,c);}catch{throw error('unavailable','Email verification is temporarily unavailable. Try again later.');}await ref.update({reqId:next});return {resent:true,resendAfterSeconds:COOLDOWN/1000};
  }
  async function verify(request:Request,link=false){const d=input(request.data);if(Object.keys(d).some(k=>!['challengeId','code'].includes(k))||typeof d.code!=='string'||!/^[0-9]{6}$/.test(d.code))throw error('invalid-argument','Enter the complete six-digit code.');
    const id=verifyId(d.challengeId),ref=challenge(id),at=now();let state:Record<string,unknown>|undefined;
    await db.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists)throw error('not-found','This verification session expired. Request a new code.');const x=s.data()!;
      if(x.status!=='pending'||expired(x.expiresAt,at))throw error('deadline-exceeded','This code expired. Request a new code.');
      if((x.purpose==='link')!==link)throw error('failed-precondition','Use the sign-in flow that started this code.');
      if(link&&(!request.auth?.uid||request.auth.uid!==x.linkUid))throw error('unauthenticated','Sign in again with your current account.');
      if((Number(x.attempts)||0)>=MAX_VERIFY)throw error('resource-exhausted','Too many incorrect codes. Request a new code later.');
      state=x;tx.update(ref,{attempts:(Number(x.attempts)||0)+1});});
    const x=state!,c=config();let result:'success'|'invalid'|'expired';try{result=await provider.verify(x.reqId as string,d.code,x.email as string,c);}catch{throw error('unavailable','Email verification is temporarily unavailable. Try again later.');}
    if(result!=='success'){if(result==='expired')throw error('deadline-exceeded','This code expired. Request a new code.');throw error('invalid-argument','That code is incorrect. Please try again.');}
    let consumed=false;await db.runTransaction(async tx=>{const s=await tx.get(ref),v=s.data();if(!v||v.status!=='pending'||expired(v.expiresAt,now()))return;const r=await tx.get(rate(`email-${String(v.emailHash)}`));if(r.data()?.latestChallengeId!==id)return;tx.update(ref,{status:'verified',verifiedAt:now()});consumed=true;});
    if(!consumed)throw error('deadline-exceeded','This code expired or was already used. Request a new code.');
    if(link){const user=await auth.getUser(request.auth!.uid);if(user.disabled)throw error('permission-denied','This account is disabled.');
      if(user.email&&user.email.toLowerCase()!==x.email)throw error('already-exists','This account already has a different email. Contact support to change it.');
      try{await auth.updateUser(user.uid,{email:x.email as string,emailVerified:true});}catch(e){if((e as {code?:string}).code==='auth/email-already-exists')throw error('already-exists','This email is linked to another account. Sign in with that email or contact support.');throw error('unavailable','The email could not be linked. Try again later.');}
      return {linked:true,email:x.email};
    }
    let user:UserRecord;try{user=await auth.getUserByEmail(x.email as string);if(user.emailVerified!==true)user=await auth.updateUser(user.uid,{emailVerified:true});}
    catch(e){if((e as {code?:string}).code!=='auth/user-not-found')throw error('unavailable','Your account could not be verified. Try again later.');
      if(x.allowSignup!==true||x.audience==='staff')throw error('failed-precondition','No account was found. Choose Create an account first.');
      try{user=await auth.createUser({email:x.email as string,emailVerified:true,...(typeof x.displayName==='string'&&x.displayName?{displayName:x.displayName}:{})});}
      catch(createError){if((createError as {code?:string}).code==='auth/email-already-exists')user=await auth.getUserByEmail(x.email as string);else throw error('unavailable','Your account could not be created. Try again later.');}}
    if(user.disabled)throw error('permission-denied','This account is disabled. Contact support.');
    if(x.audience==='staff'){
      const member=await db.doc(`shops/${options.shopId??'desi-bites-cafe'}/members/${user.uid}`).get();
      if(!member.exists)throw error('permission-denied','This account has no active shop access.');
      try { validateMembership(member.data()); } catch { throw error('permission-denied','This account has no active shop access.'); }
      const membership=member.data() as {role?:string;active?:boolean};
      if(membership.active!==true||!['owner','delivery'].includes(String(membership.role)))throw error('permission-denied','This account has no active shop access.');
    }
    await options.prepareAccount?.(user.uid);return {customToken:await auth.createCustomToken(user.uid)};
  }
  return {send:(r:Request)=>send(r),resend,verify:(r:Request)=>verify(r),linkSend:(r:Request)=>send(r,true),linkVerify:(r:Request)=>verify(r,true)};
}
