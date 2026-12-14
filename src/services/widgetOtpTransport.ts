import type { SupabaseClient } from '@supabase/supabase-js';
export interface WidgetSessionTokens { access_token: string; refresh_token: string }
export interface OtpTransport {
  request(phone: string, allowSignup: boolean): Promise<{ resend(): Promise<void>; confirm(code: string): Promise<WidgetSessionTokens> }>;
}
export function createWidgetOtpTransport(client: SupabaseClient): OtpTransport {
  async function invoke(body: object) {
    const {data,error}=await client.functions.invoke('desii-widget-auth',{body});
    if(error || !data) {
      let status: number|undefined;
      if(error && 'context' in error)status=(error.context as Response)?.status;
      if(status===429)throw new Error('Please wait before requesting or checking another code.');
      if(status===403 && error && 'context' in error) {
        // Only surface reviewed application messages, never arbitrary provider
        // responses or gateway diagnostics that could contain private values.
        const safeMessages = new Set([
          'No account was found. Choose Create an account first.',
          'This number is not authorized for staging SMS testing.',
          'This account requires its existing sign-in method or an operator review.',
        ]);
        try {
          const response = error.context as Response;
          const body = await response.clone().json();
          if(safeMessages.has(body?.message)) throw new Error(body.message);
        } catch (failure) {
          if(failure instanceof Error && safeMessages.has(failure.message)) throw failure;
        }
      }
      if(status===410)throw new Error('The verification session expired. Request a new code.');
      if(status===400)throw new Error('The code or verification request is invalid. Check your details and try again.');
      if(status===502)throw new Error('The verification service could not complete the request. Request a new code after the resend wait.');
      throw new Error('Sign-in is temporarily unavailable. Please try again later.');
    }
    return data;
  }
  return {async request(phone,allowSignup){
    const sent=await invoke({phase:'send',phoneNumber:phone,allowSignup});
    if(typeof sent.challengeId!=='string')throw new Error('The server returned an invalid verification session.');
    const challengeId=sent.challengeId;
    return {
      async resend(){await invoke({phase:'resend',phoneNumber:phone,challengeId});},
      async confirm(code){
        const result=await invoke({phase:'verify',phoneNumber:phone,challengeId,code});
        if(typeof result.session?.access_token!=='string'||typeof result.session?.refresh_token!=='string')
          throw new Error('The server did not establish a verified session.');
        return {access_token:result.session.access_token,refresh_token:result.session.refresh_token};
      },
    };
  }};
}
