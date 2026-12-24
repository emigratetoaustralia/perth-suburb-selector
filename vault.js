// Suburb names and texts are encrypted. The Patreon code is the only key, so the code must be long.
const bytes = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const text = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));

export const cleanCode = (code) => code.toUpperCase().replace(/[\s-]+/g, '');

async function open(vault, rawKey) {
  const key = await crypto.subtle.importKey('raw', rawKey, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes(vault.iv) }, key, bytes(vault.data));
  return JSON.parse(new TextDecoder().decode(plain));
}

// Returns { places, key } or null when the code is wrong.
export async function openWithCode(vault, code) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(cleanCode(code)), 'PBKDF2', false, ['deriveBits']);
  const raw = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: bytes(vault.salt), iterations: vault.rounds }, base, 256);
  try { return { places: await open(vault, raw), key: text(raw) }; } catch { return null; }
}

// Returns places, or null when the code has changed since the key was saved.
export async function openWithKey(vault, key) {
  try { return await open(vault, bytes(key)); } catch { return null; }
}
