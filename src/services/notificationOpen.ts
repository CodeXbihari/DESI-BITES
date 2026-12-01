export type NotificationOpenTarget = { eventId: string; audience: 'customer' | 'staff' | 'owner'; orderId: string };

const listeners = new Set<(target: NotificationOpenTarget) => void>();
const pending: NotificationOpenTarget[] = [];
const seen = new Set<string>();

export function parseNotificationOpen(value: unknown): NotificationOpenTarget | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (typeof data.eventId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.eventId)
    || !['customer', 'staff', 'owner'].includes(String(data.audience))
    || typeof data.orderId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(data.orderId)) return null;
  return { eventId: data.eventId, audience: data.audience as NotificationOpenTarget['audience'], orderId: data.orderId };
}

export function publishNotificationOpen(value: unknown): boolean {
  const target = parseNotificationOpen(value);
  if (!target || seen.has(target.eventId)) return false;
  seen.add(target.eventId);
  if (seen.size > 200) seen.delete(seen.values().next().value!);
  if (listeners.size) for (const listener of listeners) listener(target);
  else {
    pending.push(target);
    if (pending.length > 10) pending.shift();
  }
  return true;
}

export function subscribeNotificationOpens(listener: (target: NotificationOpenTarget) => void): () => void {
  listeners.add(listener);
  for (const target of pending.splice(0)) listener(target);
  return () => listeners.delete(listener);
}
