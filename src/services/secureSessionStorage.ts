export interface SecureKeyValue {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}
// All pieces live in platform encrypted storage. A pointer is committed only
// after every piece succeeds, so an interrupted write preserves the old session.
function createSecureSessionEntry(secure: SecureKeyValue, namespace: string) {
  if (!/^[a-zA-Z0-9_.-]+$/.test(namespace)) throw new Error('Invalid session storage namespace.');
  let sequence = 0; let pending: Promise<unknown> = Promise.resolve();
  const pointerKey = `${namespace}.pointer`;
  const keyFor = (generation: string, index: number) => `${namespace}.${generation}.${index}`;
  async function pointer() {
    const raw = await secure.getItemAsync(pointerKey);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { generation: string; count: number };
    if (!/^[a-z0-9-]+$/.test(parsed.generation) || !Number.isInteger(parsed.count) || parsed.count<1 || parsed.count>128) {
      throw new Error('Encrypted session storage is invalid.');
    }
    return parsed;
  }
  function serial<T>(action: () => Promise<T>): Promise<T> {
    const next = pending.then(action, action); pending = next; return next;
  }
  async function clean(p: { generation: string; count: number } | null) {
    if (p) for (let index=0; index<p.count; index++) await secure.deleteItemAsync(keyFor(p.generation,index));
  }
  return {
    getItem: (_key: string) => serial(async () => {
      const p = await pointer(); if (!p) return null;
      const pieces: string[] = [];
      for(let i=0;i<p.count;i++) {
        const part = await secure.getItemAsync(keyFor(p.generation,i));
        if (part === null) throw new Error('Encrypted session is incomplete. Sign in again.');
        pieces.push(part);
      }
      return decodeURIComponent(pieces.join(''));
    }),
    setItem: (_key: string, value: string) => serial(async () => {
      // Percent encoding keeps each stored piece ASCII and below native limits.
      const encoded = encodeURIComponent(value);
      if (encoded.length>1800*128) throw new Error('Session exceeds encrypted storage limit.');
      const generation = `${Date.now().toString(36)}-${(++sequence).toString(36)}`;
      const next = { generation, count: Math.max(1,Math.ceil(encoded.length/1800)) };
      const old = await pointer();
      try {
        for(let i=0;i<next.count;i++) await secure.setItemAsync(keyFor(generation,i),encoded.slice(i*1800,(i+1)*1800));
        await secure.setItemAsync(pointerKey,JSON.stringify(next));
      } catch(error) { await clean(next).catch(() => {}); throw error; }
      await clean(old).catch(() => {});
    }),
    removeItem: (_key: string) => serial(async () => {
      const old = await pointer();
      await secure.deleteItemAsync(pointerKey);
      await clean(old);
    }),
  };
}

export function createSecureSessionStorage(secure: SecureKeyValue, namespace: string) {
  const entries = new Map<string, ReturnType<typeof createSecureSessionEntry>>();
  function entry(key: string) {
    if (!entries.has(key)) {
      const encodedKey = Array.from(key).map(c=>c.codePointAt(0)!.toString(16)+'-').join('');
      entries.set(key, createSecureSessionEntry(secure, `${namespace}.${encodedKey}`));
    }
    return entries.get(key)!;
  }
  return {
    getItem: (key: string) => entry(key).getItem(key),
    setItem: (key: string, value: string) => entry(key).setItem(key,value),
    removeItem: (key: string) => entry(key).removeItem(key),
  };
}
