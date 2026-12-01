import { getNativeAppCheckToken } from './nativeAppCheck';
import { callSparkAuth } from './sparkAuthClient';

export async function provisionSparkRole(idToken: string) {
  await callSparkAuth(getNativeAppCheckToken, { action: 'provision' }, idToken);
}
