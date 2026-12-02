export type NotificationPreferences = { customerOrderUpdates: boolean; staffDeliveryAssignments: boolean; ownerNewOrders?: boolean };

export function hasNotificationPreferences(preferences: NotificationPreferences): boolean {
  return preferences.customerOrderUpdates || preferences.staffDeliveryAssignments || preferences.ownerNewOrders === true;
}

const preferenceListeners = new Set<(uid: string) => void>();
export function notifyNotificationPreferencesChanged(uid: string) {
  for (const listener of preferenceListeners) listener(uid);
}
export function subscribeNotificationPreferencesChanged(listener: (uid: string) => void) {
  preferenceListeners.add(listener);
  return () => { preferenceListeners.delete(listener); };
}

export type NotificationRequest =
  | { op: 'register'; token: string; platform: 'android' | 'ios' | 'web' }
  | { op: 'unregister'; token: string }
  | { op: 'preferences'; preferences: NotificationPreferences }
  | { op: 'getPreferences' };

export async function invokeNotificationCallable<T>(projectId: string, idToken: string, data: NotificationRequest, fetcher: typeof fetch = fetch, appCheckToken?: string | null): Promise<T> {
  if (!/^[a-z][a-z0-9-]{4,62}$/.test(projectId) || projectId.startsWith('demo-')) throw new Error('Push notifications are unavailable in the local emulator app.');
  if (typeof idToken !== 'string' || idToken.length < 20) throw new Error('Sign in to manage notification settings.');
  const keys = Object.keys(data);
  const allowed = data.op === 'register' ? ['op', 'token', 'platform']
    : data.op === 'unregister' ? ['op', 'token']
      : data.op === 'preferences' ? ['op', 'preferences'] : ['op'];
  if (keys.some(key => !allowed.includes(key))) throw new Error('Invalid notification request.');
  let response: Response;
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` };
    if (appCheckToken) headers['X-Firebase-AppCheck'] = appCheckToken;
    response = await fetcher(`https://us-central1-${projectId}.cloudfunctions.net/notificationManage`, {
      method: 'POST', headers, body: JSON.stringify({ data }),
    });
  } catch { throw new Error('Check your internet connection and try again.'); }
  let body: { result?: T; data?: T; error?: { message?: string } };
  try { body = await response.json() as typeof body; }
  catch { throw new Error('The notification service returned an invalid response.'); }
  if (!response.ok || body.error) throw new Error(body.error?.message ?? 'Notification settings could not be saved.');
  if (Object.hasOwn(body, 'result')) return body.result as T;
  if (Object.hasOwn(body, 'data')) return body.data as T;
  throw new Error('The notification service returned an invalid response.');
}
