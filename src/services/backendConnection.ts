export type BackendConnection<T> = { uid: string; backend?: T; error?: string; loading: boolean };

// Ignore late results after timeout, retry, account switch, or unmount.
// Timing out never substitutes a demo backend for the authenticated backend.
export function startBackendConnection<T>(uid: string, load: () => Promise<T>,
  publish: (state: BackendConnection<T>) => void, timeoutMs = 20_000): () => void {
  let active = true;
  publish({ uid, loading: true });
  const finish = (state: BackendConnection<T>) => {
    if (!active) return;
    active = false;
    clearTimeout(timer);
    publish(state);
  };
  const timer = setTimeout(() => finish({ uid, loading: false,
    error: 'Customer services took too long to respond. Check your connection and retry.' }), timeoutMs);
  void Promise.resolve().then(load).then(backend => finish({ uid, backend, loading: false }))
    .catch(() => finish({ uid, loading: false,
      error: 'Customer services could not connect. Check your connection or sign in again.' }));
  return () => { active = false; clearTimeout(timer); };
}
