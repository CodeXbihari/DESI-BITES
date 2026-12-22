export function stagingSessionStorage() {
  if(typeof window==='undefined') throw new Error('Browser session storage is unavailable.');
  // Pass plain methods to Supabase rather than the browser's native Storage
  // object. Native Storage objects can recurse when inspected by SDK helpers.
  return {
    getItem(key: string) { return window.sessionStorage.getItem(key); },
    setItem(key: string, value: string) { window.sessionStorage.setItem(key, value); },
    removeItem(key: string) { window.sessionStorage.removeItem(key); },
  };
}
