/* Firebase Web Messaging background worker. The Firebase config in the URL
 * query is public web-app configuration, never a server credential. */
const firebaseConfig = (() => {
  try { return JSON.parse(new URL(self.location.href).searchParams.get('config') || '{}'); }
  catch { return {}; }
})();

if (!firebaseConfig.apiKey || !firebaseConfig.projectId || !firebaseConfig.appId
  || !firebaseConfig.messagingSenderId) {
  throw new Error('Firebase Messaging worker configuration is missing.');
}

importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-messaging-compat.js');
firebase.initializeApp(firebaseConfig);
const messaging = firebase.messaging();
messaging.onBackgroundMessage(payload => {
  if (payload.notification) return; // Firebase already displayed this message.
  const title = payload.data?.title || 'Order update';
  const body = payload.data?.body || 'There is an update on your order.';
  return self.registration.showNotification(title, {
    body,
    tag: payload.data?.eventId,
    data: payload.data || {},
  });
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const payload = event.notification.data?.FCM_MSG?.data || event.notification.data || {};
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(windows => {
    const existing = windows.find(client => 'focus' in client);
    if (existing) {
      existing.postMessage({ type: 'desii-notification-open', payload });
      return existing.focus();
    }
    const target = new URL('/', self.location.origin);
    for (const key of ['orderId', 'eventId', 'audience']) {
      const queryKey = key === 'orderId' ? 'notificationOrderId' : key === 'eventId' ? 'notificationEventId' : 'notificationAudience';
      if (typeof payload[key] === 'string') target.searchParams.set(queryKey, payload[key]);
    }
    return self.clients.openWindow(target.toString());
  }));
});
