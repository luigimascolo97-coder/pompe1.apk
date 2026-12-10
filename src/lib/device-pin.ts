// PIN del telefono: sblocca la sessione già salvata anche senza server.
// Non è un secondo login: serve un accesso online iniziale; il PIN non crea token.
// PIN salvato solo come impronta (sha-256 con sale) nel portachiavi sicuro; su web è disattivato.

import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";
import type { User } from "@/src/lib/types";

const PIN_KEY = "device_pin_v1";
const USER_KEY = "cached_user_v1";
const MAX_ATTEMPTS = 5;
const LOCK_MS = 5 * 60 * 1000;

type PinRecord = { salt: string; verifier: string; attempts: number; lockedUntil?: number };

export const pinSupported = Platform.OS !== "web";
export const PIN_RE = /^\d{6}$/;

// --- sha-256 (puro JS, per non aggiungere librerie native) ---
const K = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

export function sha256(text: string): string {
  const bytes = Array.from(unescape(encodeURIComponent(text)), (c) => c.charCodeAt(0));
  const bitLen = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  for (let i = 7; i >= 0; i--) bytes.push(i >= 4 ? 0 : (bitLen >>> (i * 8)) & 0xff);
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
  const w = new Array<number>(64);
  const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < bytes.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = (bytes[off + i * 4] << 24) | (bytes[off + i * 4 + 1] << 16) | (bytes[off + i * 4 + 2] << 8) | bytes[off + i * 4 + 3];
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const t1 = (hh + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, hh].forEach((v, i) => (h[i] = (h[i] + v) | 0));
  }
  return h.map((v) => (v >>> 0).toString(16).padStart(8, "0")).join("");
}

function randomSalt(): string {
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  const arr = new Uint8Array(16);
  if (c?.getRandomValues) c.getRandomValues(arr);
  else for (let i = 0; i < 16; i++) arr[i] = Math.floor(Math.random() * 256);
  return Array.from(arr, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function readPin(): Promise<PinRecord | null> {
  if (!pinSupported) return null;
  try {
    const raw = await storage.secureGet<string>(PIN_KEY, "");
    return raw ? (JSON.parse(raw) as PinRecord) : null;
  } catch {
    return null;
  }
}

const writePin = (r: PinRecord) => storage.secureSet(PIN_KEY, JSON.stringify(r));

export async function hasPin(): Promise<boolean> {
  return (await readPin()) !== null;
}

export async function configurePin(pin: string): Promise<void> {
  if (!pinSupported) throw new Error("Il PIN si usa solo sull'app del telefono");
  if (!PIN_RE.test(pin)) throw new Error("Il PIN deve avere 6 cifre");
  const salt = randomSalt();
  await writePin({ salt, verifier: sha256(`${salt}:${pin}`), attempts: 0 });
}

export async function removePin(): Promise<void> {
  if (pinSupported) await storage.secureRemove(PIN_KEY);
}

export type PinResult = { ok: true } | { ok: false; message: string };

export async function verifyPin(pin: string): Promise<PinResult> {
  const r = await readPin();
  if (!r) return { ok: false, message: "Nessun PIN impostato" };
  const now = Date.now();
  if (r.lockedUntil && r.lockedUntil > now) {
    const min = Math.ceil((r.lockedUntil - now) / 60000);
    return { ok: false, message: `Troppi tentativi: riprova tra ${min} min` };
  }
  if (r.lockedUntil) {
    r.attempts = 0;
    r.lockedUntil = undefined;
  }
  if (PIN_RE.test(pin) && sha256(`${r.salt}:${pin}`) === r.verifier) {
    await writePin({ ...r, attempts: 0, lockedUntil: undefined });
    return { ok: true };
  }
  const attempts = r.attempts + 1;
  const locked = attempts >= MAX_ATTEMPTS;
  await writePin({ ...r, attempts, lockedUntil: locked ? now + LOCK_MS : undefined });
  return { ok: false, message: locked ? "Troppi tentativi: riprova tra 5 min" : `PIN errato (${MAX_ATTEMPTS - attempts} tentativi rimasti)` };
}

// profilo minimo dell'ultimo accesso, per entrare senza rete
export async function saveCachedUser(u: User): Promise<void> {
  const { id, name, email, role, username } = u as User & { username?: string };
  await storage.secureSet(USER_KEY, JSON.stringify({ id, name, email, role, username }));
}

export async function getCachedUser(): Promise<User | null> {
  try {
    const raw = await storage.secureGet<string>(USER_KEY, "");
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

export async function clearCachedUser(): Promise<void> {
  await storage.secureRemove(USER_KEY);
}
