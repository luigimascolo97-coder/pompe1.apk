// Banca dati dei trattori e mezzi agricoli sul telefono: modelli più diffusi già caricati + mezzi salvati da te.

import { storage } from "@/src/utils/storage";

export interface Tractor {
  id: string;
  name: string; // modello (es. Fiat 880 DT)
  plate: string; // targa o matricola
  pump: string; // pompa / impianto iniezione
  notes: string;
  uses: number;
  seed?: boolean;
}

const KEY = "tractors_v1";

// modelli diffusi (marca + modello/serie, con l'impianto tipico quando noto)
const SEED: [string, string][] = [
  ["Fiat 450", "Bosch in linea"], ["Fiat 480", "Bosch in linea"], ["Fiat 500", "Bosch in linea"], ["Fiat 540", "Bosch in linea"], ["Fiat 640", "Bosch in linea"],
  ["Fiat 780", "Bosch in linea"], ["Fiat 880", "Bosch in linea"], ["Fiat 1000", "Bosch in linea"], ["Fiat 80-90", "Bosch VE"], ["Fiat 70-66", "Bosch VE"],
  ["FiatAgri 60-90", "Bosch VE"], ["FiatAgri 80-90", "Bosch in linea"], ["FiatAgri 90-90", "Bosch in linea"], ["FiatAgri 100-90", "Bosch in linea"], ["Fiat 55-66", "Bosch VE"],
  ["New Holland TD5", "Bosch VE"], ["New Holland TL", "Bosch VE"], ["New Holland TS", "Bosch VP44"], ["New Holland TM", "Bosch VP44"], ["New Holland T4", "Common rail"],
  ["New Holland T5", "Common rail"], ["New Holland T6", "Common rail"], ["New Holland T7", "Common rail"], ["New Holland TN", "Bosch VE"],
  ["Landini 6500", "Bosch in linea"], ["Landini 8500", "Bosch in linea"], ["Landini Rex", "Common rail"], ["Landini Mistral", "Bosch VE"], ["Landini Globus", "Bosch VE"],
  ["Landini Powerfarm", "Bosch VE"], ["Landini Legend", "Bosch in linea"], ["Landini 5000", "Bosch VE"],
  ["Same Explorer", "Bosch in linea"], ["Same Frutteto", "Bosch in linea"], ["Same Argon", "Bosch VE"], ["Same Dorado", "Bosch VE"], ["Same Virtus", "Common rail"],
  ["Same Leopard", "Bosch in linea"], ["Same Centauro", "Bosch in linea"], ["Same Minitauro", "Bosch in linea"], ["Same Iron", "Common rail"],
  ["Lamborghini R3", "Bosch in linea"], ["Lamborghini R4", "Bosch in linea"], ["Lamborghini Premium", "Bosch in linea"], ["Lamborghini Sprint", "Bosch VE"], ["Lamborghini Crono", "Bosch VE"],
  ["Lamborghini Nitro", "Common rail"], ["Lamborghini Spark", "Common rail"],
  ["Deutz-Fahr Agrotron", "Iniettore-pompa / Common rail"], ["Deutz-Fahr Agroplus", "Bosch in linea"], ["Deutz-Fahr Agrofarm", "Bosch in linea"], ["Deutz-Fahr Agrolux", "Bosch in linea"],
  ["Deutz-Fahr 5G", "Common rail"], ["Deutz-Fahr 6", "Common rail"], ["Deutz DX", "Bosch in linea"], ["Deutz D 6206", "Bosch in linea"],
  ["John Deere 6200", "Stanadyne"], ["John Deere 6300", "Stanadyne"], ["John Deere 6400", "Bosch VP44 / Stanadyne"], ["John Deere 6600", "Stanadyne"], ["John Deere 3050", "Bosch in linea"],
  ["John Deere 5M", "Common rail"], ["John Deere 6M", "Common rail"], ["John Deere 6R", "Common rail"], ["John Deere 5R", "Common rail"],
  ["Massey Ferguson 135", "CAV / Lucas DPA"], ["Massey Ferguson 165", "CAV / Lucas DPA"], ["Massey Ferguson 240", "Lucas DPA"], ["Massey Ferguson 365", "Lucas DPA"],
  ["Massey Ferguson 390", "Lucas DPA"], ["Massey Ferguson 4255", "Lucas / Delphi"], ["Massey Ferguson 5455", "Delphi"], ["Massey Ferguson 6290", "Bosch VE"], ["Massey Ferguson 5700", "Common rail"],
  ["Case IH JX", "Bosch VE"], ["Case IH Maxxum", "Bosch VP44 / Common rail"], ["Case IH Puma", "Common rail"], ["Case IH Farmall", "Common rail"], ["Case IH 844", "Bosch in linea"],
  ["Kubota B", "Denso / Zexel"], ["Kubota L", "Denso / Zexel"], ["Kubota M", "Denso"], ["Kubota M7", "Common rail Denso"],
  ["Antonio Carraro Tigre", "Bosch VE"], ["Antonio Carraro TTR", "Bosch VE"], ["Antonio Carraro SRX", "Common rail"], ["Antonio Carraro TRX", "Bosch VE"], ["Antonio Carraro Ergit", "Bosch VE"],
  ["BCS Vithar", "Bosch VE"], ["BCS Invictus", "Bosch VE"], ["BCS Volcan", "Common rail"], ["BCS Valiant", "Bosch VE"],
  ["Goldoni Star", "Bosch VE"], ["Goldoni Euro", "Bosch VE"], ["Pasquali Orion", "Bosch VE"], ["Valtra N", "Common rail"], ["Valtra A", "Bosch in linea"],
  ["Claas Arion", "Common rail"], ["Claas Axos", "Common rail"], ["Renault Ares", "Bosch VP44"], ["Ford 5000", "CAV / Simms"], ["Ford 7610", "Bosch VE"],
  ["Zetor Proxima", "Bosch in linea"], ["McCormick X", "Common rail"], ["Valpadana 6000", "Bosch in linea"], ["Motore VM", "Bosch VE"], ["Motore Lombardini", "Pompette singole"],
  ["Motore Perkins", "Lucas / Delphi DP"], ["Motore Iveco Aifo 8045", "Bosch VE"], ["Motore Deutz 1013", "Pompe singole PLD"],
];

let cache: Tractor[] | null = null;

async function mine(): Promise<Tractor[]> {
  if (cache === null) cache = ((await storage.getItem(KEY, null as never)) as Tractor[] | null) ?? [];
  return cache;
}
async function save(list: Tractor[]) {
  cache = list;
  await storage.setItem(KEY, list as never);
}

const seeded: Tractor[] = SEED.map(([name, pump], i) => ({ id: `seed-${i}`, name, plate: "", pump, notes: "", uses: 0, seed: true }));
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export async function myTractors(): Promise<Tractor[]> {
  return [...(await mine())].sort((a, b) => b.uses - a.uses || a.name.localeCompare(b.name));
}

// suggerimenti mentre scrivi: bastano 2 lettere; prima i tuoi mezzi, poi i modelli più diffusi
export async function suggestTractors(q: string, limit = 6): Promise<Tractor[]> {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (q.replace(/\s/g, "").length < 2) return [];
  const hay = (t: Tractor) => `${t.name} ${t.plate} ${t.pump}`.toLowerCase();
  const match = (t: Tractor) => words.every((w) => hay(t).includes(w));
  // prima i nomi in cui una parola inizia con le lettere scritte (es. "la" -> Landini, non "Holland")
  const starts = (t: Tractor) => words.every((w) => `${t.name} ${t.plate}`.toLowerCase().split(/[\s\-/()]+/).some((x) => x.startsWith(w)));
  const rank = (list: Tractor[]) => [...list.filter(starts), ...list.filter((t) => !starts(t))];
  const own = rank((await myTractors()).filter(match));
  const ownNames = new Set(own.map((t) => norm(t.name)));
  return [...own, ...rank(seeded.filter((t) => match(t) && !ownNames.has(norm(t.name))))].slice(0, limit);
}

export const tractorLabel = (t: Pick<Tractor, "name" | "plate">) => (t.plate ? `${t.name} (${t.plate})` : t.name);

// ogni mezzo scritto viene ricordato per la volta dopo
export async function rememberTractor(text: string, extra: Partial<Tractor> = {}): Promise<void> {
  const raw = text.trim();
  if (raw.length < 2) return;
  const m = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  const name = (m ? m[1] : raw).trim();
  const plate = (m ? m[2] : extra.plate ?? "").trim();
  const list = [...(await mine())];
  const hit = list.find((t) => norm(t.name) === norm(name) && norm(t.plate) === norm(plate));
  if (hit) {
    hit.uses += 1;
    Object.assign(hit, { ...extra, name: hit.name, plate: hit.plate });
  } else {
    const seed = seeded.find((s) => norm(s.name) === norm(name));
    list.push({ id: `t-${Date.now().toString(36)}`, name, plate, pump: extra.pump ?? seed?.pump ?? "", notes: extra.notes ?? "", uses: 1 });
  }
  await save(list);
}

export async function upsertTractor(t: Omit<Tractor, "uses" | "id"> & { id?: string }): Promise<void> {
  const list = [...(await mine())];
  const i = t.id ? list.findIndex((x) => x.id === t.id) : -1;
  if (i >= 0) list[i] = { ...list[i], ...t, id: list[i].id };
  else list.push({ ...t, id: `t-${Date.now().toString(36)}`, uses: 0 });
  await save(list);
}

export async function deleteTractor(id: string): Promise<void> {
  await save((await mine()).filter((t) => t.id !== id));
}
