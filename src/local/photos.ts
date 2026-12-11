// Foto salvate sul telefono (funzionano senza internet): foto dei ricambi e foto degli interventi.
// Sul telefono il file viene copiato nella memoria dell'app; nell'anteprima web si salva come immagine incorporata.

import * as FS from "expo-file-system/legacy";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";
import type { Part } from "@/src/lib/types";

const PART_KEY = "part_photos_v1";
const JOB_KEY = "job_photos_v1";
const listeners = new Set<() => void>();
let partMap: Record<string, string> | null = null;

const rand = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

// anteprima web: immagine ridimensionata (lato lungo max 1600 px) e compressa in JPEG
const MAX_SIDE = 1600;
async function toDataUri(uri: string): Promise<string> {
  const blob = await (await fetch(uri)).blob();
  const raw = await new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("Foto non leggibile"));
    r.readAsDataURL(blob);
  });
  if (!blob.type.startsWith("image/") || typeof document === "undefined") return raw;
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new window.Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = raw;
    });
    const k = Math.min(1, MAX_SIDE / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * k);
    c.height = Math.round(img.height * k);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    const out = c.toDataURL("image/jpeg", 0.7);
    return out.length < raw.length ? out : raw;
  } catch {
    return raw;
  }
}

// Sul telefono il file sta in una cartella permanente dell'app (documenti/photos, mai cache).
// Si salva solo il NOME del file ("rel:xxx.jpg"): il percorso completo della cartella può cambiare
// (es. Expo Go o aggiornamento dell'app), quindi viene ricostruito a ogni apertura.
const REL = "rel:";
const photoDir = () => `${FS.documentDirectory}photos/`;

// riferimento salvato -> indirizzo da mostrare (accetta anche i vecchi percorsi completi)
export function photoUri(ref: string | null | undefined): string | null {
  if (!ref) return null;
  if (ref.startsWith(REL)) return FS.documentDirectory ? `${photoDir()}${ref.slice(REL.length)}` : null;
  const i = ref.indexOf("/photos/");
  if (ref.startsWith("file:") && i >= 0 && FS.documentDirectory) return `${photoDir()}${ref.slice(i + 8)}`;
  return ref;
}

// nome del file nella cartella foto (per backup), o null per le foto incorporate (web)
export function photoFileName(ref: string): string | null {
  if (ref.startsWith(REL)) return ref.slice(REL.length);
  const i = ref.indexOf("/photos/");
  return ref.startsWith("file:") && i >= 0 ? ref.slice(i + 8) : null;
}

// copia la foto scelta in un posto che non viene cancellato
// prefix: entità e codice (es. "part-ABC123", "taratura-xyz") per un pacchetto foto ordinato e riconoscibile
export async function keepPhoto(uri: string, prefix = ""): Promise<string> {
  if (Platform.OS === "web" || !FS.documentDirectory) return toDataUri(uri);
  await FS.makeDirectoryAsync(photoDir(), { intermediates: true }).catch(() => {});
  const tag = prefix.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40);
  const name = `${tag ? `${tag}-` : ""}${rand()}.jpg`;
  await FS.copyAsync({ from: uri, to: `${photoDir()}${name}` });
  const info = await FS.getInfoAsync(`${photoDir()}${name}`);
  if (!info.exists) throw new Error("Foto non salvata sul telefono");
  return `${REL}${name}`;
}

export async function dropPhoto(ref: string): Promise<void> {
  const uri = photoUri(ref);
  if (uri?.startsWith("file:")) await FS.deleteAsync(uri, { idempotent: true }).catch(() => {});
}

// --- backup: foto dentro il file e ripristino nella cartella permanente ---
export const PHOTO_KEYS = [PART_KEY, JOB_KEY];

export async function exportPhotoFiles(refs: string[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  if (Platform.OS === "web" || !FS.documentDirectory) return out;
  for (const r of new Set(refs)) {
    const name = photoFileName(r);
    if (!name || out[name]) continue;
    try {
      out[name] = await FS.readAsStringAsync(`${photoDir()}${name}`, { encoding: FS.EncodingType.Base64 });
    } catch {
      // file non più presente: lo salto
    }
  }
  return out;
}

// scrive le foto del backup e restituisce come trasformare i riferimenti (sul web diventano immagini incorporate)
export async function importPhotoFiles(files: Record<string, string>): Promise<(ref: string) => string> {
  if (Platform.OS === "web" || !FS.documentDirectory) {
    return (ref) => {
      const n = photoFileName(ref);
      return n && files[n] ? `data:image/jpeg;base64,${files[n]}` : ref;
    };
  }
  await FS.makeDirectoryAsync(photoDir(), { intermediates: true }).catch(() => {});
  for (const [name, b64] of Object.entries(files)) {
    if (!/^[\w.-]+$/.test(name)) continue;
    await FS.writeAsStringAsync(`${photoDir()}${name}`, b64, { encoding: FS.EncodingType.Base64 });
  }
  return (ref) => {
    const n = photoFileName(ref);
    return n ? `${REL}${n}` : ref;
  };
}

// dopo l'importazione: rilegge le foto salvate
export function resetPhotoCache() {
  partMap = null;
  listeners.forEach((l) => l());
}

// Una sola foto per prodotto, condivisa tra Magazzino, furgone e Intervento sul campo:
// stesso codice (senza spazi/trattini) = stesso prodotto; senza codice vale il nome (come il "gemello" in officina).
type PhotoPart = Pick<Part, "id" | "code"> & { name?: string; alt_codes?: Part["alt_codes"] };
const norm = (s?: string | null) => (s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const partKey = (p: PhotoPart) => (norm(p.code) ? `c:${norm(p.code)}` : norm(p.name) ? `n:${norm(p.name)}` : `i:${p.id}`);
// i codici alternativi servono SOLO a trovare una foto (mai a cancellarla: potrebbero essere il codice di un altro prodotto)
const altKeys = (p: PhotoPart) => (p.alt_codes ?? []).map((a) => norm(a.code)).filter(Boolean).map((c) => `c:${c}`);
const ownKeys = (p: PhotoPart) => [partKey(p), `i:${p.id}`]; // chiavi di questo prodotto (anche il vecchio salvataggio per id)

export const partPhotoUri = (m: Record<string, string>, p: PhotoPart): string | null =>
  photoUri([...ownKeys(p), ...altKeys(p)].map((k) => m[k]).find(Boolean));

async function loadParts() {
  if (partMap === null) {
    const raw = ((await storage.getItem(PART_KEY, null as never)) as Record<string, string> | null) ?? {};
    // vecchie chiavi "c:AB-12 3" -> "c:AB123"
    const m: Record<string, string> = {};
    for (const [k, raw0] of Object.entries(raw)) {
      const n = photoFileName(raw0);
      const v = n ? `${REL}${n}` : raw0; // vecchi percorsi completi -> solo nome file
      const nk = k.startsWith("c:") ? `c:${norm(k.slice(2))}` : k;
      if (m[nk] && m[nk] !== v) await dropPhoto(v);
      else m[nk] = v;
    }
    partMap = m;
  }
  return partMap;
}

// foto salvata col vecchio sistema (per id): la sposto sul prodotto così la vede anche il gemello officina/furgone
export async function adoptLegacyPhoto(p: PhotoPart): Promise<void> {
  const m = await loadParts();
  const k = partKey(p);
  const legacy = m[`i:${p.id}`];
  if (!legacy || k === `i:${p.id}`) return;
  if (!m[k]) m[k] = legacy;
  else if (m[k] !== legacy) await dropPhoto(legacy);
  delete m[`i:${p.id}`];
  await storage.setItem(PART_KEY, m as never);
  listeners.forEach((l) => l());
}

export async function setPartPhoto(p: PhotoPart, uri: string | null): Promise<void> {
  const m = await loadParts();
  const k = partKey(p);
  const old = new Set(ownKeys(p).map((x) => m[x]).filter(Boolean));
  for (const x of ownKeys(p)) delete m[x]; // niente copie separate dello stesso prodotto
  for (const u of old) if (u !== uri) await dropPhoto(u);
  if (uri) m[k] = uri;
  else delete m[k];
  await storage.setItem(PART_KEY, m as never);
  listeners.forEach((l) => l());
}

export function usePartPhotos(): Record<string, string> {
  const [m, setM] = useState<Record<string, string>>(partMap ?? {});
  useEffect(() => {
    const load = () => void loadParts().then((x) => setM({ ...x }));
    load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
  }, []);
  return m;
}

export async function getJobPhotosCount(): Promise<number> {
  const m = ((await storage.getItem(JOB_KEY, null as never)) as Record<string, string[]> | null) ?? {};
  return Object.values(m).reduce((a, v) => a + (v?.length ?? 0), 0);
}

export async function getJobPhotos(jobId: string): Promise<string[]> {
  const m = ((await storage.getItem(JOB_KEY, null as never)) as Record<string, string[]> | null) ?? {};
  return m[jobId] ?? [];
}

export async function setJobPhotos(jobId: string, uris: string[]): Promise<void> {
  const m = ((await storage.getItem(JOB_KEY, null as never)) as Record<string, string[]> | null) ?? {};
  m[jobId] = uris;
  await storage.setItem(JOB_KEY, m as never);
}
