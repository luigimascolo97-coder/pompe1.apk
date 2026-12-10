// Database locale sul telefono (AsyncStorage): magazzino officina + furgoni, movimenti, liste di carico, storico prezzi.
// Funziona offline; i dati restano sul dispositivo.

import { storage } from "@/src/utils/storage";

export interface LPart {
  id: string;
  name: string;
  code: string;
  alt_codes: { code: string; label: string }[];
  category: string;
  quantity: number;
  min_stock: number;
  purchase_price: number;
  purchase_price_vat?: number | null;
  sale_price: number;
  supplier: string;
  location: string;
  vehicle_id: string | null;
  created_at: string;
  deleted_at?: string | null;
}
export type Doc = Record<string, unknown> & { id: string };

interface DB {
  parts: LPart[];
  moves: Doc[];
  load_items: Doc[];
  prices: Doc[];
  vans: { id: string; name: string; plate?: string }[];
  imported_at: string | null;
}

const KEY = "local_warehouse_db_v1";
const FLAG = "local_warehouse_on";
let mem: DB | null = null;
let enabled: boolean | null = null;

export const newId = () => Array.from({ length: 24 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
export const nowIso = () => new Date().toISOString();

export async function localEnabled(): Promise<boolean> {
  // attivo di serie: il magazzino vive sul telefono anche senza server
  if (enabled === null) enabled = (await storage.getItem<boolean>(FLAG, true)) !== false;
  return enabled;
}

export async function setLocalEnabled(v: boolean) {
  enabled = v;
  await storage.setItem(FLAG, v);
}

export async function db(): Promise<DB> {
  if (!mem) {
    // una chiave per collezione: evita il limite di ~2 MB per valore su Android
    const get = async <T,>(k: string, f: T) => ((await storage.getItem(`${KEY}:${k}`, null as never)) as T | null) ?? f;
    mem = {
      parts: await get<LPart[]>("parts", []),
      moves: await get<Doc[]>("moves", []),
      load_items: await get<Doc[]>("load_items", []),
      prices: await get<Doc[]>("prices", []),
      vans: await get<DB["vans"]>("vans", []),
      imported_at: await get<string | null>("imported_at", null),
    };
  }
  return mem;
}

let saving: Promise<void> | null = null;
export async function save() {
  const d = await db();
  // scritture in fila: l'ultima vince sempre
  let ok: unknown = true;
  if (d.moves.length > 5000) d.moves.length = 5000; // storico movimenti: gli ultimi 5000
  saving = (saving ?? Promise.resolve()).then(async () => {
    for (const k of ["parts", "moves", "load_items", "prices", "vans", "imported_at"] as const) {
      if ((await storage.setItem(`${KEY}:${k}`, d[k] as never)) === false) ok = false;
    }
  });
  await saving;
  if (ok === false) throw new Error("Memoria del telefono piena o non disponibile: modifica non salvata");
}

export async function replaceAll(data: Omit<DB, "imported_at">) {
  mem = { ...data, imported_at: nowIso() };
  await save();
}

export async function stats() {
  const d = await db();
  return { parts: d.parts.filter((p) => !p.deleted_at).length, moves: d.moves.length, imported_at: d.imported_at };
}
