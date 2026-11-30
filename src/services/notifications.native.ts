import { Platform } from 'react-native';
import { getApp } from '@react-native-firebase/app';
import { getAuth } from '@react-native-firebase/auth';
import { deleteToken, getInitialNotification, getMessaging, getToken, onMessage, onNotificationOpenedApp, onTokenRefresh, registerDeviceForRemoteMessages } from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, AuthorizationStatus, EventType } from '@notifee/react-native';
import { invokeNotificationCallable, type NotificationRequest } from './notificationCallable';
import { getNativeAppCheckToken } from './nativeAppCheck';
import { replaceNotificationTokens } from './notificationTokenLifecycle';
import { publishNotificationOpen } from './notificationOpen';
import { createSupabaseSession, isSupabasePreviewEnabled } from '../backend/supabase/client';
import { unwrap } from '../backend/supabase/repositories';

export type NotificationPreferences = { customerOrderUpdates: boolean; staffDeliveryAssignments: boolean };
const DEFAULTS: NotificationPreferences = { customerOrderUpdates: false, staffDeliveryAssignments: false };
const registeredTokens = new Set<string>();
let tokenRefreshWrites: Promise<void> = Promise.resolve();
let stopTokenRefresh: (() => void) | null = null;

async function invoke<T = unknown>(data: NotificationRequest): Promise<T> {
  const user = getAuth().currentUser;
  if (!user) throw new Error('Sign in to manage notification settings.');
  if (!getAuth().emulatorConfig && isSupabasePreviewEnabled()) {
    const { client } = createSupabaseSession(user.uid, () => getAuth().currentUser);
    const result = unwrap(await client.rpc('desii_notification_manage', { body: data }));
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Your sign-in changed.');
    return result as T;
  }
  const token = await user.getIdToken();
  const projectId = getApp().options.projectId;
  if (!projectId) throw new Error('Firebase project configuration is missing.');
  const appCheckToken = await getNativeAppCheckToken();
  if (!appCheckToken) throw new Error('App verification could not be completed. Update and reopen the app.');
  return invokeNotificationCallable<T>(projectId, token, data, fetch, appCheckToken);
}

function nativeMessaging() {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') throw new Error('Push notifications are available in the Android and iOS apps.');
  return getMessaging(getApp());
}

async function preparePermission() {
  await notifee.createChannel({ id: 'order_updates', name: 'Order updates', importance: AndroidImportance.HIGH, sound: 'default' });
  if (Platform.OS === 'ios') await registerDeviceForRemoteMessages(nativeMessaging());
  const permission = await notifee.requestPermission();
  if (permission.authorizationStatus < AuthorizationStatus.AUTHORIZED && permission.authorizationStatus !== AuthorizationStatus.PROVISIONAL) {
    throw new Error('Notifications are disabled in system settings. Enable them for Desi Bites to receive order updates.');
  }
}

export async function getNotificationPreferences(): Promise<NotificationPreferences> {
  const result = await invoke<{ preferences?: NotificationPreferences }>({ op: 'getPreferences' });
  return result?.preferences ?? DEFAULTS;
}

export async function saveNotificationPreferences(preferences: NotificationPreferences) {
  const enabled = preferences.customerOrderUpdates || preferences.staffDeliveryAssignments;
  let currentToken: string | null = null;
  if (enabled) {
    await preparePermission();
    currentToken = await getToken(nativeMessaging());
    await replaceNotificationTokens(
      registeredTokens,
      currentToken,
      token => invoke({ op: 'register', token, platform: Platform.OS as 'android' | 'ios' }).then(() => undefined),
      token => invoke({ op: 'unregister', token }).then(() => undefined),
    );
  }
  await invoke({ op: 'preferences', preferences });
  if (!enabled) {
    const messaging = nativeMessaging();
    for (const token of [...registeredTokens]) await invoke({ op: 'unregister', token });
    await deleteToken(messaging).catch(() => undefined);
    registeredTokens.clear();
  }
}

export async function removeNotificationDevice() {
  stopTokenRefresh?.();
  stopTokenRefresh = null;
  await tokenRefreshWrites;
  const messaging = nativeMessaging();
  const currentToken = await getToken(messaging).catch(() => null);
  if (currentToken) registeredTokens.add(currentToken);
  for (const token of [...registeredTokens]) await invoke({ op: 'unregister', token });
  await deleteToken(messaging).catch(() => undefined);
  registeredTokens.clear();
}

export async function startNotificationsForUser(uid: string): Promise<() => void> {
  const user = getAuth().currentUser;
  if (!user || user.uid !== uid) return () => {};
  const preferences = await getNotificationPreferences();
  if (!preferences.customerOrderUpdates && !preferences.staffDeliveryAssignments) return () => {};
  const messaging = nativeMessaging();
  if (Platform.OS === 'ios') await registerDeviceForRemoteMessages(messaging);
  const token = await getToken(messaging);
  await replaceNotificationTokens(
    registeredTokens,
    token,
    value => invoke({ op: 'register', token: value, platform: Platform.OS as 'android' | 'ios' }).then(() => undefined),
    value => invoke({ op: 'unregister', token: value }).then(() => undefined),
  );
  const stopRefresh = onTokenRefresh(messaging, nextToken => {
    tokenRefreshWrites = tokenRefreshWrites.catch(() => undefined).then(() => replaceNotificationTokens(
      registeredTokens,
      nextToken,
      value => invoke({ op: 'register', token: value, platform: Platform.OS as 'android' | 'ios' }).then(() => undefined),
      value => invoke({ op: 'unregister', token: value }).then(() => undefined),
    )).catch(() => undefined);
  });
  stopTokenRefresh?.();
  stopTokenRefresh = stopRefresh;
  const stopMessage = onMessage(messaging, async message => {
    const title = message.notification?.title;
    const body = message.notification?.body;
    if (!title && !body) return;
    await notifee.displayNotification({ title: title ?? 'Order update', body: body ?? 'There is a new update on your order.', data: message.data, android: { channelId: 'order_updates', pressAction: { id: 'default' } } });
  });
  const stopOpened = onNotificationOpenedApp(messaging, message => publishNotificationOpen(message.data));
  void getInitialNotification(messaging).then(message => { if (message) publishNotificationOpen(message.data); }).catch(() => undefined);
  const stopNotifee = notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS) publishNotificationOpen(detail.notification?.data);
  });
  return () => {
    stopRefresh();
    if (stopTokenRefresh === stopRefresh) stopTokenRefresh = null;
    stopMessage();
    stopOpened();
    stopNotifee();
  };
}
