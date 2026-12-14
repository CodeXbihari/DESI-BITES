export function stagingSessionStorage() {
  if(typeof window==='undefined') throw new Error('Browser session storage is unavailable.');
  return window.sessionStorage;
}
