import postgres from 'npm:postgres@3.4.7';
import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { createWidgetAuthHandler } from './handler.ts';
import { createWidgetStore } from './store.ts';
import { BRIDGE_PROVIDER, issueWidgetSession } from './session.ts';
import { msg91Widget, WidgetProviderFailure } from '../_shared/msg91-widget.ts';

const url='https://wfjsjsmbesykvvbcsqft.supabase.co';
const staging=Deno.env.get('SUPABASE_URL')===url;
const db=Deno.env.get('SUPABASE_DB_URL');
const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
const secret=Deno.env.get('DESII_WIDGET_SESSION_SECRET')??'';
const sql=staging&&db?postgres(db,{max:2,prepare:false}):null;
// Increased allowance applies only to this exact staging deployment. Resend
// cooldown, verification limits, global budget and test-phone gate are unchanged.
const store=createWidgetStore(sql!,staging?10:5);

async function issue(phone:string,allowSignup:boolean){
  if(!sql||!key||secret.length<43)throw Error('Session bridge unavailable');
  // Per-phone transaction lock prevents simultaneous first sign-ins creating
  // duplicate identities. Auth itself also enforces phone uniqueness.
  return sql.begin(async tx=>{
    await tx`select pg_advisory_xact_lock(4108,hashtext(${phone}))`;
    const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    return issueWidgetSession(phone,allowSignup,secret,{
      async find(value){
        const [row]=await tx`select id from auth.users where phone=${value.slice(1)} or phone=${value}`;
        if(!row)return null;
        const {data,error}=await admin.auth.admin.getUserById(row.id);
        if(error)throw Error('Account lookup failed');
        return data.user;
      },
      async create(id,value,password){
        const {data,error}=await admin.auth.admin.createUser({id,phone:value,password,phone_confirm:true,
          app_metadata:{desii_auth_bridge:BRIDGE_PROVIDER}});
        if(error||!data.user)throw Error('Account creation failed');
        return data.user;
      },
      async signIn(value,password){
        // A fresh client per exchange prevents cross-request session sharing.
        const auth=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
        const {data,error}=await auth.auth.signInWithPassword({phone:value,password});
        if(error||!data.session)throw Error('Session creation failed');
        return {access_token:data.session.access_token,refresh_token:data.session.refresh_token};
      },
    });
  });
}
const handler=createWidgetAuthHandler({authKey:Deno.env.get('MSG91_AUTH_KEY')??'',
  widgetId:Deno.env.get('MSG91_WIDGET_ID')??'',tokenAuth:Deno.env.get('MSG91_WIDGET_TOKEN_AUTH')?.trim(),
  digestKey:Deno.env.get('DESII_OTP_DIGEST_KEY')??'',
  smsEnabled:Deno.env.get('DESII_WIDGET_SMS_ENABLED')==='true',webOrigin:Deno.env.get('DESII_AUTH_WEB_ORIGIN'),
  testPhoneDigest:Deno.env.get('DESII_WIDGET_TEST_PHONE_DIGEST')},store,issue,async (...args)=>{
    try { return await msg91Widget(...args); }
    catch(error) {
      if(error instanceof WidgetProviderFailure)console.warn(JSON.stringify({
        event:'widget_provider_failure',phase:args[1],reason:error.reason,httpStatus:error.httpStatus,
        hints:error.hints,messageKind:error.messageKind,
      }));
      throw error;
    }
  },async phone=>{
    if(!sql||!key)throw Error('Account lookup unavailable');
    const [row]=await sql`select id from auth.users where phone=${phone} or phone=${phone.slice(1)} limit 1`;
    if(!row)return false;
    const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
    const {data,error}=await admin.auth.admin.getUserById(row.id);
    if(error)throw Error('Account lookup failed');
    return data.user.phone_confirmed_at!==null && data.user.app_metadata?.desii_auth_bridge===BRIDGE_PROVIDER
      && (!data.user.banned_until||Date.parse(data.user.banned_until)<=Date.now())
      && !data.user.factors?.some(f=>f.status==='verified');
  });
Deno.serve(request=>{
  if(request.method==='OPTIONS') return new Response(null,{status:204,headers:{'Cache-Control':'no-store'}});
  return Response.json({message:'Phone OTP sign-in has been disabled. Use email OTP.'},{status:410,headers:{'Cache-Control':'no-store'}});
});
