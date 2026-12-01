import { getToken } from 'firebase/app-check';
import { getConfiguredWebAppCheck } from '../config/firebase.web';
import { callSparkAuth } from './sparkAuthClient';

export async function getWebAppCheckToken() {
  const app = getConfiguredWebAppCheck();
  return app ? (await getToken(app)).token : null;
}

export async function provisionSparkRole(idToken: string) {
  await callSparkAuth(getWebAppCheckToken, { action: 'provision' }, idToken);
}
