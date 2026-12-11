// Archivio tecnico sul telefono: tarature storiche (slide/documenti digitalizzati, es. anni '90) e teoria pompe/iniettori.
// Ogni scheda ha valori/testo estratti (ricercabili e letti da Diesel AI) e allegati salvati nel pacchetto foto del telefono.
import * as FS from "expo-file-system/legacy";
import { Platform } from "react-native";

import { storage } from "@/src/utils/storage";
import { keepPhoto } from "@/src/local/photos";

export const TECH_KEY = "techdocs_v1";
export const TECH_CATEGORIES = ["Pompe", "Iniettori", "Tarature e tabelle", "Slide storiche"] as const;

export interface TechFile { ref: string; name: string; mime: string }
export interface TechDoc {
  id: string;
  kind: "storica" | "teoria";
  category: (typeof TECH_CATEGORIES)[number];
  title: string;
  pump_code: string;
  brand: string;
  year: string;
  values: string; // valori di taratura (es. "Q mandata 1000 g/min: 42 mm³")
  text: string; // testo/indice estratto da Diesel AI
  notes: string;
  files: TechFile[];
  created_at: string;
  updated_at: string;
}

const rand = () => Math.random().toString(36).slice(2, 10);

export async function listTech(): Promise<TechDoc[]> {
  return ((await storage.getItem(TECH_KEY, null as never)) as TechDoc[] | null) ?? [];
}

async function blobToDataUri(uri: string): Promise<string> {
  if (uri.startsWith("data:")) return uri;
  const blob = await (await fetch(uri)).blob();
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("File non leggibile"));
    r.readAsDataURL(blob);
  });
}

// file allegato copiato nella cartella permanente (immagini nel pacchetto foto, PDF come documento)
export async function keepTechFile(uri: string, name: string, mime: string, tag: string): Promise<TechFile> {
  if (mime.startsWith("image/")) return { ref: await keepPhoto(uri, `tech-${tag}`), name, mime };
  if (Platform.OS === "web" || !FS.documentDirectory) return { ref: await blobToDataUri(uri), name, mime }; // web: incorporato, resta dopo il ricaricamento
  const dir = `${FS.documentDirectory}techdocs/`;
  await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const dest = `${dir}${tag}-${rand()}-${name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-60)}`;
  await FS.copyAsync({ from: uri, to: dest });
  return { ref: dest, name, mime };
}

// --- PDF/documenti nel backup (anche Wi-Fi): base64 per nome file; le immagini viaggiano con le foto ---
const MAX_DOC_BYTES = 25 * 1024 * 1024;
const safeName = (s: string) => s.replace(/[^A-Za-z0-9._-]/g, "_").slice(-80);
// chiave del file nel backup: nome del file salvato; per i PDF incorporati (web) id scheda + nome
const fileKey = (d: TechDoc, f: TechFile) => safeName(f.ref.startsWith("data:") ? `${d.id}-${f.name}` : f.ref.split("/").pop()?.split("?")[0] ?? "");
const isDoc = (f: TechFile) => !f.mime?.startsWith("image/") && typeof f.ref === "string";

export async function exportTechFiles(docs: TechDoc[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const f of docs.flatMap((d) => (d.files ?? []).filter(isDoc).map((x) => ({ ...x, key: fileKey(d, x) })))) {
    const name = f.key;
    if (!name || out[name]) continue;
    try {
      if (f.ref.startsWith("data:")) {
        out[name] = f.ref.slice(f.ref.indexOf(",") + 1);
        continue;
      }
      if (Platform.OS === "web" || !FS.documentDirectory) continue;
      const info = await FS.getInfoAsync(f.ref);
      if (!info.exists || (info.size ?? 0) > MAX_DOC_BYTES) continue;
      out[name] = await FS.readAsStringAsync(f.ref, { encoding: FS.EncodingType.Base64 });
    } catch {
      // file non più presente: lo salto
    }
  }
  return out;
}

// scrive i documenti del backup e ricollega i riferimenti delle schede
export async function importTechFiles(files: Record<string, string>, docs: TechDoc[]): Promise<TechDoc[]> {
  const names = Object.keys(files).filter((n) => /^[\w.-]+$/.test(n));
  if (!names.length) return docs;
  const map = new Map<string, string>();
  if (Platform.OS === "web" || !FS.documentDirectory) {
    for (const n of names) map.set(n, `data:application/pdf;base64,${files[n]}`);
  } else {
    const dir = `${FS.documentDirectory}techdocs/`;
    await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
    for (const n of names) {
      await FS.writeAsStringAsync(`${dir}${n}`, files[n], { encoding: FS.EncodingType.Base64 });
      map.set(n, `${dir}${n}`);
    }
  }
  return docs.map((d) => ({ ...d, files: (d.files ?? []).map((f) => (isDoc(f) && map.has(fileKey(d, f)) ? { ...f, ref: map.get(fileKey(d, f))! } : f)) }));
}

export async function saveTech(doc: Partial<TechDoc> & { kind: TechDoc["kind"] }): Promise<TechDoc> {
  const all = await listTech();
  const now = new Date().toISOString();
  const i = doc.id ? all.findIndex((d) => d.id === doc.id) : -1;
  const base: TechDoc = { id: `tec_${rand()}`, category: doc.kind === "storica" ? "Slide storiche" : "Pompe", title: "", pump_code: "", brand: "", year: "", values: "", text: "", notes: "", files: [], created_at: now, updated_at: now, kind: doc.kind };
  const next: TechDoc = { ...(i >= 0 ? all[i] : base), ...doc, updated_at: now } as TechDoc;
  next.pump_code = next.pump_code.replace(/\s+/g, "").toUpperCase();
  if (!next.title.trim() && !next.pump_code) throw new Error("Scrivi un titolo o un codice pompa");
  if (i >= 0) all[i] = next;
  else all.unshift(next);
  await storage.setItem(TECH_KEY, all as never);
  return next;
}

export async function deleteTech(id: string) {
  await storage.setItem(TECH_KEY, (await listTech()).filter((d) => d.id !== id) as never);
}

export function searchTech(all: TechDoc[], q: string): TechDoc[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return all;
  return all.filter((d) => {
    const hay = [d.title, d.pump_code, d.brand, d.year, d.values, d.text, d.notes, d.category].join(" ").toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// indice compatto per Diesel AI (studio di teoria e tarature)
export async function techIndexForAi(maxChars = 25000) {
  let used = 0;
  const out: Record<string, unknown>[] = [];
  for (const d of await listTech()) {
    const item = { tipo: d.kind === "storica" ? "taratura storica" : "teoria", categoria: d.category, titolo: d.title, pompa: d.pump_code, marca: d.brand, anno: d.year, valori: d.values.slice(0, 800), testo: d.text.slice(0, 1500), note: d.notes.slice(0, 300) };
    used += JSON.stringify(item).length;
    if (used > maxChars) break;
    out.push(item);
  }
  return out;
}
