// Flotta sul telefono: aggiunta e modifica dei veicoli/furgoni anche senza server (dati completi, persistenti).
// Ogni veicolo resta anche un furgone del magazzino (stesso id) per caricare merce e fare inventario.
import { storage } from "@/src/utils/storage";
import { db, save } from "@/src/local/store";

const KEY = "fleet_vehicles_v1";
type Rec = Record<string, unknown>;
const rand = () => Math.random().toString(36).slice(2, 10);
const FIELDS = ["name", "plate", "brand", "model", "insurance_expiry", "bollo_expiry", "revisione_expiry", "notes", "km", "last_service_km", "service_interval_km", "kind", "setup", "vehicle_type"];

async function list(): Promise<Rec[]> {
  return ((await storage.getItem(KEY, null as never)) as Rec[] | null) ?? [];
}

export async function fleetDetails(): Promise<Map<string, Rec>> {
  return new Map((await list()).map((v) => [String(v.id), v]));
}

// salva (crea o modifica) un veicolo sul telefono; da server: solo ricorda i dati
export async function saveVehicleLocal(id: string | null, body: Rec, fromServer = false): Promise<Rec> {
  const all = await list();
  const d = await db();
  const now = new Date().toISOString();
  const clean: Rec = {};
  for (const k of FIELDS) if (k in body) clean[k] = body[k];
  if (!id && !String(clean.name ?? "").trim()) throw new Error("Scrivi il nome del veicolo");
  const vid = id ?? `veh_${rand()}`;
  const curIdx = all.findIndex((v) => v.id === vid);
  const van = d.vans.find((v) => v.id === vid);
  const cur: Rec = curIdx >= 0 ? all[curIdx] : { id: vid, name: van?.name ?? "", plate: van?.plate ?? "", kind: "furgone", km: 0, renewals: [], created_at: now };
  const next: Rec = { ...cur, ...clean, id: vid, updated_at: now, ...(fromServer ? {} : { _local: true }) };
  if (curIdx >= 0) all[curIdx] = next;
  else all.push(next);
  await storage.setItem(KEY, all as never);
  if (van) {
    van.name = String(next.name || van.name);
    van.plate = String(next.plate ?? van.plate ?? "");
  } else d.vans.push({ id: vid, name: String(next.name), plate: String(next.plate ?? "") });
  await save();
  return next;
}

// veicoli creati solo sul telefono (id "veh_"): sempre visibili anche quando la lista arriva dal server o dalla copia salvata
export async function withLocalVehicles<T extends Rec>(list: T[]): Promise<T[]> {
  const ids = new Set(list.map((v) => String(v.id)));
  const det = await fleetDetails();
  const d = await db();
  // tipo veicolo (furgone aziendale / auto personale) e dati salvati sul telefono anche per i veicoli del server
  for (const v of list) {
    const loc = det.get(String(v.id));
    if (loc?.vehicle_type && !v.vehicle_type) (v as Rec).vehicle_type = loc.vehicle_type;
  }
  const extra = d.vans
    .filter((v) => v.id.startsWith("veh_") && !ids.has(v.id))
    .map((v) => ({ kind: "furgone", km: 0, renewals: [], ...(det.get(v.id) ?? {}), id: v.id, name: v.name, plate: v.plate ?? "" }) as unknown as T);
  return [...list, ...extra];
}

export async function deleteVehicleLocal(id: string) {
  const d = await db();
  if (d.parts.some((p) => p.vehicle_id === id && !p.deleted_at && p.quantity > 0)) throw new Error("Sul furgone ci sono ancora ricambi: spostali prima in Officina");
  d.vans = d.vans.filter((v) => v.id !== id);
  // articoli rimasti a zero sul furgone eliminato: tolti (lo storico movimenti resta)
  const now = new Date().toISOString();
  for (const p of d.parts) if (p.vehicle_id === id && !p.deleted_at) p.deleted_at = now;
  await save();
  await storage.setItem(KEY, (await list()).filter((v) => v.id !== id) as never);
  return null;
}

export async function getVehicleLocal(id: string): Promise<Rec | null> {
  const det = (await fleetDetails()).get(id);
  if (det) return { renewals: [], ...det };
  const van = (await db()).vans.find((v) => v.id === id);
  return van ? { id: van.id, name: van.name, plate: van.plate ?? "", kind: "furgone", km: 0, renewals: [] } : null;
}
