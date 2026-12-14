import type postgres from 'npm:postgres@3.4.7';
import { AuthFailure, type Phase, type WidgetStore } from './handler.ts';
export function createWidgetStore(sql:postgres.Sql, sendsPerPhonePerHour=5):WidgetStore {
if(!Number.isInteger(sendsPerPhonePerHour)||sendsPerPhonePerHour<1||sendsPerPhonePerHour>10)
  throw Error('Invalid OTP send allowance');
const fail=(status:number,message:string)=>new AuthFailure(status,message);
const limited=()=>fail(429,'Please wait before trying again.');
const expired=()=>fail(410,'This verification session expired. Request a new code.');
return {
  async reserve(phase,digest,body){
    if(!sql)throw Error('Store unavailable');
    return sql.begin(async tx=>{
      await tx`select pg_advisory_xact_lock(4107,hashtext(${digest}))`;
      const [prior]=await tx`select *,lease_until>now() as busy,expires_at<=now() as expired,
        next_send_at>now() as cooling,send_window<=now()-interval '1 hour' as new_window
        from desii_private.auth_otp_challenges where phone_digest=${digest}`;
      if(prior?.busy)throw limited();
      const lease=crypto.randomUUID();
      if(phase!=='send' && (!prior||prior.challenge_id!==body.challengeId||!prior.pending||prior.expired))throw expired();
      if(phase==='verify'){
        if(prior.verify_attempts>=5)throw limited();
        await tx`update desii_private.auth_otp_challenges set verify_attempts=verify_attempts+1,
          lease=${lease},lease_until=now()+interval '45 seconds' where phone_digest=${digest}`;
      }else{
        if(prior?.cooling || (prior&&!prior.new_window&&prior.send_attempts>=sendsPerPhonePerHour)
          || (phase==='resend'&&(prior.resend_attempts>=2||prior.verify_attempts>=5)))throw limited();
        const budget=await tx`insert into desii_private.auth_sms_budget(id,window_started,requests) values(true,now(),1)
          on conflict(id) do update set requests=case when auth_sms_budget.window_started<=now()-interval '1 hour'
            then 1 else auth_sms_budget.requests+1 end,
            window_started=case when auth_sms_budget.window_started<=now()-interval '1 hour' then now() else auth_sms_budget.window_started end
          where auth_sms_budget.window_started<=now()-interval '1 hour' or auth_sms_budget.requests<60 returning id`;
        if(!budget.length)throw limited();
        if(phase==='send'){
          const challengeId=crypto.randomUUID();
          await tx`insert into desii_private.auth_otp_challenges
            (phone_digest,challenge_id,audience,allow_signup,expires_at,send_window,send_attempts,next_send_at,lease,lease_until)
            values(${digest},${challengeId},'customer',${body.allowSignup===true},now()+interval '5 minutes',
              ${prior&&!prior.new_window?prior.send_window:new Date()},${prior&&!prior.new_window?prior.send_attempts+1:1},
              now()+interval '60 seconds',${lease},now()+interval '45 seconds')
            on conflict(phone_digest) do update set challenge_id=excluded.challenge_id,audience=excluded.audience,
              allow_signup=excluded.allow_signup,expires_at=excluded.expires_at,pending=false,verify_attempts=0,resend_attempts=0,
              send_window=excluded.send_window,send_attempts=excluded.send_attempts,next_send_at=excluded.next_send_at,
              lease=excluded.lease,lease_until=excluded.lease_until,widget_request_id=null`;
          return {challengeId,lease,allowSignup:body.allowSignup===true};
        }
        await tx`update desii_private.auth_otp_challenges set resend_attempts=resend_attempts+1,
          send_attempts=case when ${prior.new_window} then 1 else send_attempts+1 end,
          send_window=case when ${prior.new_window} then now() else send_window end,
          next_send_at=now()+interval '60 seconds',lease=${lease},lease_until=now()+interval '45 seconds'
          where phone_digest=${digest}`;
      }
      return {challengeId:prior.challenge_id as string,lease,allowSignup:prior.allow_signup===true,
        widgetRequestId:prior.widget_request_id as string|undefined};
    });
  },
  async complete(phase:Phase,digest,lease,result,requestId){
    if(!sql)throw Error('Store unavailable');
    const rows=await sql`update desii_private.auth_otp_challenges set lease_until=now(),
      widget_request_id=case when ${result}='expired' or (${phase}='verify' and ${result}='success') then null
        else coalesce(${requestId??null},widget_request_id) end,
      pending=case when ${phase}='send' then ${result}='success'
        when ${result}='expired' or (${phase}='verify' and ${result}='success') then false else pending end
      where phone_digest=${digest} and lease=${lease} and lease_until>now() and expires_at>now() returning challenge_id`;
    return rows.length===1;
  },
};
}
