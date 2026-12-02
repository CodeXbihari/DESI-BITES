import { Platform } from 'react-native';
import { callSparkAuth } from './sparkAuthClient';

async function appCheckToken() {
  if (Platform.OS === 'web') return (await import('./sparkRole.web')).getWebAppCheckToken();
  return (await import('./nativeAppCheck')).getNativeAppCheckToken();
}

export async function manageDeliveryPin(input: { operation: 'upsert' | 'remove'; shopId: string; phoneNumber: string; pin?: string; displayName?: string }, idToken: string) {
  return callSparkAuth<{ uid?: string; removed?: boolean }>(appCheckToken, { action: 'staffPinManage', ...input }, idToken);
}

export async function signInDeliveryWithPin(phoneNumber: string, pin: string) {
  const result = await callSparkAuth<{ customToken?: string }>(appCheckToken, {
    action: 'staffPinLogin', shopId: process.env.EXPO_PUBLIC_DESII_SHOP_ID, phoneNumber, pin,
  });
  if (!result.customToken) throw new Error('Delivery sign-in failed. Please try again.');
  const auth = await import('./authService');
  return auth.signInWithCustomToken(result.customToken);
}

export async function signInOwnerWithPin(phoneNumber: string, pin: string) {
  const result = await callSparkAuth<{ customToken?: string }>(appCheckToken, {
    action: 'adminPinLogin', shopId: process.env.EXPO_PUBLIC_DESII_SHOP_ID, phoneNumber, pin,
  });
  if (!result.customToken) throw new Error('Admin sign-in failed. Please try again.');
  const auth = await import('./authService');
  return auth.signInWithCustomToken(result.customToken);
}
