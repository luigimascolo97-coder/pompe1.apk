// Flotta sul telefono: aggiunta e modifica dei veicoli/furgoni anche senza server (dati completi, persistenti).
// Ogni veicolo resta anche un furgone del magazzino (stesso id) per caricare merce e fare inventario.
import { storage } from "@/src/utils/storage";
import { db, save } from "@/src/local/store";

const KEY = "fleet_vehicles_v1";
type Rec = Record<string, unknown>;
const rand = () => Math.random().toString(36).slice(2, 10);
const FIELDS = ["name", "plate", "brand", "model", "insurance_expiry", "bollo_expiry", "revisione_expiry", "notes", "km", "last_service_km", "service_interval_km", "service_date", "last_service_at", "kind", "setup", "vehicle_type", "renewals"];
// campi che il server accetta in modifica (per riallineare le modifiche fatte sul telefono)
const PATCHABLE = ["name", "plate", "brand", "model", "insurance_expiry", "bollo_expiry", "revisione_expiry", "notes", "km", "last_service_km", "service_interval_km", "service_date", "vehicle_type"];
const NUMERIC = ["km", "last_service_km", "service_interval_km"];
const DEADLINE_FIELDS: Record<string, string> = { assicurazione: "insurance_expiry", bollo: "bollo_expiry", revisione: "revisione_expiry" };
const VEHICLES_CACHE = "cache:/api/vehicles";

async function list(): Promise<Rec[]> {
  return ((await storage.getItem(KEY, null as never)) as Rec[] | null) ?? [];
}

export async function fleetDetails(): Promise<Map<string, Rec>> {
  return new Map((await list()).map((v) => [String(v.id), v]));
}

const cachedList = async () => ((await storage.getItem(VEHICLES_CACHE, null as never)) as Rec[] | null) ?? [];
const strip = ({ deadlines: _d, alert: _a, ...v }: Rec): Rec => v;
const unionRenewals = (a: unknown, b: unknown): Rec[] => {
  const m = new Map<string, Rec>();
  for (const r of [...((a as Rec[]) ?? []), ...((b as Rec[]) ?? [])]) if (r && typeof r === "object") m.set(String(r.id ?? JSON.stringify(r)), r);
  return [...m.values()].sort((x, y) => String(y.data ?? "").localeCompare(String(x.data ?? "")));
};
const dayDiff = (d: string) => {
  const t = new Date();
  return Math.round((new Date(`${d.slice(0, 10)}T00:00:00`).getTime() - new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime()) / 86400000);
};

// scadenze (assicurazione, bollo, revisione) calcolate dai dati del veicolo: valgono anche senza server
function withDeadlines(v: Rec): Rec {
  const deadlines = Object.entries(DEADLINE_FIELDS)
    .map(([tipo, f]) => ({ tipo, data: String(v[f] ?? "").slice(0, 10) }))
    .filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x.data))
    .map((x) => ({ ...x, giorni: dayDiff(x.data) }))
    .sort((a, b) => a.giorni - b.giorni);
  return { ...v, deadlines, alert: deadlines.some((x) => x.giorni <= 45) };
}

interface Ctx { det: Map<string, Rec>; vans: { id: string; name: string; plate?: string }[]; cached: Rec[] }
const loadCtx = async (): Promise<Ctx> => ({ det: await fleetDetails(), vans: (await db()).vans, cached: await cachedList() });

// scheda completa di un veicolo: dati di base (server o ultima copia) + modifiche salvate sul telefono, che non vengono mai sovrascritte
function view(ctx: Ctx, id: string, base?: Rec | null): Rec | null {
  const det = ctx.det.get(id);
  const van = ctx.vans.find((v) => v.id === id);
  const cached = ctx.cached.find((v) => String(v.id) === id);
  if (!base && !det && !van && !cached) return null;
  const hasBase = !!(base ?? cached);
  const out: Rec = { kind: "furgone", km: 0, last_service_km: 0, service_interval_km: 15000, renewals: [], ...(van ? { name: van.name, plate: van.plate ?? "" } : {}), ...strip(cached ?? {}), ...strip(base ?? {}) };
  if (det) {
    if (det._local || !hasBase) {
      for (const k of FIELDS) {
        if (!(k in det) || k === "renewals") continue;
        // vecchie schede create con km a zero: non coprono i km già noti
        if ((k === "km" || k === "last_service_km") && !Number(det[k]) && Number(out[k])) continue;
        out[k] = det[k];
      }
    } else if (det.vehicle_type && !out.vehicle_type) out.vehicle_type = det.vehicle_type;
    out.renewals = unionRenewals(out.renewals, det.renewals);
  }
  out.id = id;
  return withDeadlines(out);
}

export async function viewVehicle(id: string, base?: Rec | null): Promise<Rec | null> {
  return view(await loadCtx(), id, base);
}

// ultima scheda arrivata dal server: aggiorna la copia salvata della lista, così senza rete si riparte da lì
export async function rememberServerVehicle(v: Rec) {
  if (!v?.id) return;
  const all = await cachedList();
  const i = all.findIndex((x) => String(x.id) === String(v.id));
  if (i >= 0) all[i] = { ...all[i], ...v };
  else all.push(v);
  await storage.setItem(VEHICLES_CACHE, all as never);
}

// modifiche fatte sul telefono e non ancora arrivate al server (null se non ce ne sono)
export async function pendingVehiclePatch(id: string): Promise<Rec | null> {
  const det = (await fleetDetails()).get(id);
  if (!det?._local) return null;
  const out: Rec = {};
  for (const k of PATCHABLE) if (k in det && det[k] !== undefined) out[k] = det[k];
  return out;
}

// salva (crea o modifica) un veicolo sul telefono; da server: solo ricorda i dati
export async function saveVehicleLocal(id: string | null, body: Rec, fromServer = false): Promise<Rec> {
  const all = await list();
  const d = await db();
  const now = new Date().toISOString();
  const clean: Rec = {};
  for (const k of FIELDS) if (k in body) clean[k] = body[k];
  for (const k of NUMERIC) {
    if (!(k in clean)) continue;
    const n = Number(clean[k]);
    if (clean[k] === null || clean[k] === "" || !isFinite(n) || n < 0 || (k === "service_interval_km" && n <= 0)) delete clean[k];
    else clean[k] = n;
  }
  if ("plate" in clean) clean.plate = String(clean.plate ?? "").trim().toUpperCase();
  if (!id && !String(clean.name ?? "").trim()) throw new Error("Scrivi il nome del veicolo");
  if ("name" in clean && !String(clean.name ?? "").trim()) delete clean.name;
  const vid = id ?? `veh_${rand()}`;
  const curIdx = all.findIndex((v) => v.id === vid);
  const van = d.vans.find((v) => v.id === vid);
  const cached = (await cachedList()).find((v) => String(v.id) === vid);
  // prima modifica sul telefono: parto dalla scheda già nota (km, scadenze, rinnovi), non da zero
  const cur: Rec = curIdx >= 0 ? all[curIdx] : { ...strip(cached ?? {}), id: vid, name: cached?.name ?? van?.name ?? "", plate: cached?.plate ?? van?.plate ?? "", created_at: cached?.created_at ?? now };
  const next: Rec = { ...cur, ...clean, id: vid, updated_at: now, _local: !fromServer };
  if (fromServer) {
    next.renewals = unionRenewals(clean.renewals, cur.renewals);
    await rememberServerVehicle({ ...body, id: vid });
  }
  if (curIdx >= 0) all[curIdx] = next;
  else all.push(next);
  if ((await storage.setItem(KEY, all as never)) === false) throw new Error("Memoria del telefono piena o non disponibile: modifica non salvata");
  if (van) {
    van.name = String(next.name || van.name);
    van.plate = String(next.plate ?? van.plate ?? "");
  } else d.vans.push({ id: vid, name: String(next.name), plate: String(next.plate ?? "") });
  await save();
  return (await viewVehicle(vid)) ?? next;
}

// "Tagliando fatto": il conteggio riparte dai km indicati (stessa regola del server)
export async function serviceDoneLocal(id: string, km: number): Promise<Rec> {
  if (!isFinite(km) || km < 0) throw new Error("Km non validi");
  if (!(await viewVehicle(id))) throw new Error("Veicolo non trovato su questo telefono");
  return saveVehicleLocal(id, { km, last_service_km: km, last_service_at: new Date().toISOString(), service_date: null });
}

// rinnovo (assicurazione, bollo, revisione, manutenzione): resta nello storico e aggiorna la scadenza del mezzo
export async function addRenewalLocal(id: string, body: Rec): Promise<Rec> {
  const cur = await viewVehicle(id);
  if (!cur) throw new Error("Veicolo non trovato su questo telefono");
  const data = String(body.data ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error("Data rinnovo non valida");
  const costo = Math.round((Number(body.costo) || 0) * 100) / 100;
  if (costo < 0) throw new Error("Il costo non può essere negativo");
  const tipo = String(body.tipo ?? "");
  const renewal = { id: `rn_${rand()}`, tipo, data, costo, pagato: body.pagato !== false, note: String(body.note ?? "") };
  const field = DEADLINE_FIELDS[tipo];
  return saveVehicleLocal(id, { renewals: [renewal, ...((cur.renewals as Rec[]) ?? [])], ...(field ? { [field]: data } : {}) });
}

// lista veicoli: ogni scheda con le modifiche del telefono e le scadenze calcolate; in più i veicoli che esistono solo sul telefono
export async function withLocalVehicles<T extends Rec>(list: T[]): Promise<T[]> {
  const ctx = await loadCtx();
  const ids = new Set(list.map((v) => String(v.id)));
  const out = list.map((v) => (view(ctx, String(v.id), v) ?? v) as T);
  const extra = ctx.vans
    .filter((v) => !ids.has(v.id) && (v.id.startsWith("veh_") || ctx.det.get(v.id)?._local))
    .map((v) => view(ctx, v.id) as unknown as T)
    .filter(Boolean);
  return [...out, ...extra];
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
  await storage.setItem(VEHICLES_CACHE, (await cachedList()).filter((v) => String(v.id) !== id) as never);
  return null;
}
