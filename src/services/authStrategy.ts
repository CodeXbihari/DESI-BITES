export type OtpAudience = 'customer' | 'staff';
export type OtpProvider = 'msg91-custom-token' | 'firebase-phone';

export function otpProviderForAudience(audience: OtpAudience): OtpProvider {
  return audience === 'customer' ? 'msg91-custom-token' : 'firebase-phone';
}
