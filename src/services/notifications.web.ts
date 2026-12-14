import { getApps, initializeApp } from 'firebase/app';
import { deleteToken, getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { replaceNotificationTokens } from './notificationTokenLifecycle';
import { publishNotificationOpen } from './notificationOpen';
import { hasNotificationPreferences, type NotificationPreferences } from './notificationCallable';
import { supabaseAuthRuntime, supabaseCurrentUser } from './supabaseAuthRuntime';
import { unwrap } from '../backend/supabase/repositories';

const DEFAULTS: NotificationPreferences = { customerOrderUpdates: false, staffDeliveryAssignments: false };
const registeredTokens = new Set<string>();
let stopMessage: (() => void) | null = null;

async function invoke<T>(data: Record<string, unknown>): Promise<T> {
  const user = supabaseCurrentUser();
  if (!user) throw new Error('Sign in to manage notification settings.');
  const { client } = supabaseAuthRuntime();
  const result = unwrap(await client.rpc('desii_notification_manage', { body: data }));
  if (supabaseCurrentUser()?.uid !== user.uid) throw new Error('Your sign-in changed.');
  return result as T;
}

function messagingApp() {
  const config={apiKey:process.env.EXPO_PUBLIC_FIREBASE_API_KEY,authDomain:process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId:process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID,appId:process.env.EXPO_PUBLIC_FIREBASE_APP_ID,
    messagingSenderId:process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID};
  if(Object.values(config).some(value=>!value)) throw new Error('Staging Web Push messaging configuration is missing.');
  return getApps().find(app=>app.name==='desii-staging-messaging')??initializeApp(config,'desii-staging-messaging');
}

function configForWorker() {
  const options = messagingApp().options;
  const config = {
    apiKey: options.apiKey,
    authDomain: options.authDomain,
    projectId: options.projectId,
    appId: options.appId,
    messagingSenderId: options.messagingSenderId,
  };
  if (Object.values(config).some(value => typeof value !== 'string' || !value)) throw new Error('Firebase Web Messaging configuration is incomplete.');
  return config;
}

async function messagingReady() {
  if (!('serviceWorker' in navigator) || !('Notification' in window) || !await isSupported()) {
    throw new Error('Web push is not supported by this browser.');
  }
  const vapidKey = process.env.EXPO_PUBLIC_FIREBASE_VAPID_KEY;
  if (!vapidKey) throw new Error('Web push is not configured. Set the Firebase Web Push public VAPID key.');
  const script = new URL('/firebase-messaging-sw.js', window.location.origin);
  script.searchParams.set('config', JSON.stringify(configForWorker()));
  const registration = await navigator.serviceWorker.register(script, { scope: '/' });
  const messaging = getMessaging(messagingApp());
  return { messaging, token: await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration }) };
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const result = await invoke<{ preferences?: NotificationPreferences }>({ op: 'getPreferences' });
  return result?.preferences ?? DEFAULTS;
}

export async function saveNotificationPreferences(preferences: NotificationPreferences) {
  const enabled = hasNotificationPreferences(preferences);
  let token: string | null = null;
  if (enabled) {
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('Allow browser notifications to receive order updates.');
    } else if (Notification.permission !== 'granted') {
      throw new Error('Browser notifications are blocked. Enable them in site settings to continue.');
    }
    token = (await messagingReady()).token;
    if (!token) throw new Error('The browser did not provide a notification token.');
    await replaceNotificationTokens(
      registeredTokens,
      token,
      value => invoke({ op: 'register', token: value, platform: 'web' }).then(() => undefined),
      value => invoke({ op: 'unregister', token: value }).then(() => undefined),
    );
  }
  await invoke({ op: 'preferences', preferences });
  if (!enabled) await removeNotificationDevice();
}

export async function removeNotificationDevice() {
  stopMessage?.(); stopMessage = null;
  const canManageBrowserToken = typeof window !== 'undefined' && 'Notification' in window
    && Notification.permission === 'granted' && 'serviceWorker' in navigator && await isSupported();
  if (canManageBrowserToken) {
    const { messaging, token } = await messagingReady();
    const tokens = new Set(registeredTokens);
    if (token) tokens.add(token);
    for (const value of tokens) await invoke({ op: 'unregister', token: value });
    await deleteToken(messaging);
  } else {
    for (const token of registeredTokens) await invoke({ op: 'unregister', token });
  }
  registeredTokens.clear();
}

export async function startNotificationsForUser(uid: string): Promise<() => void> {
  const user = supabaseCurrentUser();
  if (!user || user.uid !== uid || typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') return () => {};
  const preferences = await getNotificationPreferences();
  if (!hasNotificationPreferences(preferences)) return () => {};
  const { messaging, token } = await messagingReady();
  await replaceNotificationTokens(
    registeredTokens,
    token,
    value => invoke({ op: 'register', token: value, platform: 'web' }).then(() => undefined),
    value => invoke({ op: 'unregister', token: value }).then(() => undefined),
  );
  stopMessage?.();
  const onWorkerMessage = (event: MessageEvent) => {
    if (event.data?.type === 'desii-notification-open') publishNotificationOpen(event.data.payload);
  };
  navigator.serviceWorker.addEventListener('message', onWorkerMessage);
  const params = new URLSearchParams(window.location.search);
  const orderId = params.get('notificationOrderId'), eventId = params.get('notificationEventId'), audience = params.get('notificationAudience');
  if (orderId && eventId && audience) {
    publishNotificationOpen({ orderId, eventId, audience });
    params.delete('notificationOrderId'); params.delete('notificationEventId'); params.delete('notificationAudience');
    const query = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
  }
  const stop = onMessage(messaging, payload => {
    const title = payload.notification?.title ?? payload.data?.title ?? 'Order update';
    const body = payload.notification?.body ?? payload.data?.body ?? 'There is an update on your order.';
    if (Notification.permission === 'granted') {
      const notification = new Notification(title, { body, tag: typeof payload.data?.eventId === 'string' ? payload.data.eventId : undefined });
      notification.onclick = () => { window.focus(); publishNotificationOpen(payload.data); notification.close(); };
    }
  });
  stopMessage = stop;
  return () => {
    stop();
    if (stopMessage === stop) stopMessage = null;
    navigator.serviceWorker.removeEventListener('message', onWorkerMessage);
  };
}
