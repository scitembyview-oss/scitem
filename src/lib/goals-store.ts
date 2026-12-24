// Edited targets, notes and name choices of the "เป้าหมายรายคน" tab. They stay in this browser (never sent anywhere)
// and are encrypted with the teacher password, in localStorage and in the backup file alike.
import { emptyState, type State } from './goals';

const STORE = 'scitem-goals';
type Blob = { iter: number; salt: string; iv: string; ct: string };
const un64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const to64 = (u: Uint8Array) => { let s = ''; u.forEach((b) => (s += String.fromCharCode(b))); return btoa(s); };

async function derive(pw: string, salt: Uint8Array<ArrayBuffer>, iter: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function unseal(key: CryptoKey, b: Blob): Promise<State> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: un64(b.iv) }, key, un64(b.ct));
  const s = JSON.parse(new TextDecoder().decode(plain));
  if (s?.v !== 1) throw new Error('version');
  return { ...emptyState(), ...s };
}

export async function openStore(pw: string) {
  let raw: string | null = null;
  try { raw = localStorage.getItem(STORE); } catch {}
  let salt = crypto.getRandomValues(new Uint8Array(16));
  let iter = 200000;
  let key: CryptoKey | null = null;
  let state = emptyState();
  let lost = false;
  if (raw) {
    try {
      const b: Blob = JSON.parse(raw);
      const s = un64(b.salt);
      const k = await derive(pw, s, b.iter);
      state = await unseal(k, b);
      [salt, iter, key] = [s, b.iter, k];
    } catch {
      // Saved under another password: keep that copy aside instead of writing over it
      lost = true;
      try { localStorage.setItem(`${STORE}-old-${Date.now()}`, raw); } catch {}
    }
  }
  const k = key ?? (await derive(pw, salt, iter));
  const seal = async (): Promise<string> => {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(state)));
    return JSON.stringify({ iter, salt: to64(salt), iv: to64(iv), ct: to64(new Uint8Array(ct)) } satisfies Blob);
  };
  let queue: Promise<boolean> = Promise.resolve(true);
  // Fix the salt right away, so a second tab opened now shares this key
  if (!key) try { localStorage.setItem(STORE, await seal()); } catch {}
  return {
    get state() { return state; },
    set state(s: State) { state = s; },
    lost,
    /** false when the browser refuses to store (private window, full) */
    save: () => (queue = queue.then(async () => {
      try { localStorage.setItem(STORE, await seal()); return true; } catch { return false; }
    })),
    backup: seal,
    /** Reads a backup file; throws if it is not one or was made under another password */
    async read(text: string): Promise<State> {
      const b: Blob = JSON.parse(text);
      return unseal(await derive(pw, un64(b.salt), b.iter), b);
    },
    /** Another tab of this browser saved */
    async refresh() {
      try { state = await unseal(k, JSON.parse(localStorage.getItem(STORE)!)); return true; } catch { return false; }
    },
  };
}
export type Store = Awaited<ReturnType<typeof openStore>>;
