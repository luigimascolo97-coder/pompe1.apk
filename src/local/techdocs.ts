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

// file allegato copiato nella cartella permanente (immagini nel pacchetto foto, PDF come documento)
export async function keepTechFile(uri: string, name: string, mime: string, tag: string): Promise<TechFile> {
  if (mime.startsWith("image/")) return { ref: await keepPhoto(uri, `tech-${tag}`), name, mime };
  if (Platform.OS === "web" || !FS.documentDirectory) return { ref: uri, name, mime };
  const dir = `${FS.documentDirectory}techdocs/`;
  await FS.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const dest = `${dir}${tag}-${rand()}-${name.replace(/[^A-Za-z0-9._-]/g, "_").slice(-60)}`;
  await FS.copyAsync({ from: uri, to: dest });
  return { ref: dest, name, mime };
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
