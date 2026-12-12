import { lab } from "@/src/lib/lab";
// File di backup unico (manuale o via Wi-Fi): costruzione, anteprima dell'unione e applicazione.
// Formato invariato dalla versione 1: i backup delle versioni precedenti restano importabili.

import { storage } from "@/src/utils/storage";
import { exportPhotoFiles, importPhotoFiles, PHOTO_KEYS, resetPhotoCache } from "@/src/local/photos";
import { dumpList, localDump, restoreServerDumpLocally, stamp } from "@/src/local/restore";
import { getPrefs } from "@/src/lib/prefs";
import { myTractors } from "@/src/local/tractors";
import { exportTechFiles, importTechFiles, TECH_KEY, type TechDoc } from "@/src/local/techdocs";

const WH = "local_warehouse_db_v1";
const AI_THREADS = "ai_threads_v1";
// memoria e cronologia di Diesel AI + copia offline di olio e filtri
export const LOCAL_KEYS = [...PHOTO_KEYS, AI_THREADS, "ai_memory_v1", "assistant_chat", "cache:/api/waste", "local_waste_v1", "local_cash_v1", "cars_v1", "eobd_history_v1", "lab_settings_v1", "lab_profiles_v1", "local_calibrations_v1", "equiv_groups_v1", "compare_tables_v1", "fleet_vehicles_v1", "techdocs_v1", "fault_memory_v1", "labor_types_v1", "tractors_v1", "field_restock_v1", "field_draft_v1", "local_warehouse_on", ...["parts", "moves", "load_items", "prices", "vans", "imported_at"].map((k) => `${WH}:${k}`)];

export interface BackupFile {
  app: "dieseltech";
  version: 1;
  created_at: string;
  device?: string; // nome del dispositivo che ha creato il file
  server: Record<string, unknown[]> | null;
  local: Record<string, unknown>;
  photo_files?: Record<string, string>;
  doc_files?: Record<string, string>; // PDF/documenti delle schede tecniche (campo opzionale: i vecchi file restano validi)
}

// dati del telefono (foto, trattori, lavorazioni…): il file aggiunge/aggiorna, non cancella
async function mergeLocal(k: string, v: unknown): Promise<unknown> {
  const cur = (await storage.getItem(k, null as never)) as unknown;
  if (Array.isArray(cur) && Array.isArray(v)) {
    const key = (x: unknown) => (x && typeof x === "object" && "id" in x ? String((x as { id: unknown }).id) : JSON.stringify(x));
    const m = new Map((cur as unknown[]).map((x) => [key(x), x]));
    for (const x of v) {
      const old = m.get(key(x));
      if (!old || stamp(x) >= stamp(old)) m.set(key(x), x);
    }
    return [...m.values()];
  }
  if (cur && v && typeof cur === "object" && typeof v === "object" && !Array.isArray(cur)) return { ...(cur as object), ...(v as object) };
  return v ?? cur;
}

function photoRefs(local: Record<string, unknown>): string[] {
  const parts = Object.values((local.part_photos_v1 as Record<string, string>) ?? {});
  const jobs = Object.values((local.job_photos_v1 as Record<string, string[]>) ?? {}).flat();
  const draft = (local.field_draft_v1 as { photos?: string[] } | null)?.photos ?? [];
  const tech = ((local.techdocs_v1 as { files?: { ref: string; mime: string }[] }[] | null) ?? []).flatMap((d) => (d.files ?? []).filter((f) => f.mime?.startsWith("image/")).map((f) => f.ref));
  return [...parts, ...jobs, ...draft, ...tech].filter((x) => typeof x === "string");
}

function mapRefs(local: Record<string, unknown>, fn: (r: string) => string) {
  const pm = local.part_photos_v1 as Record<string, string> | undefined;
  if (pm) local.part_photos_v1 = Object.fromEntries(Object.entries(pm).map(([k, v]) => [k, fn(v)]));
  const jm = local.job_photos_v1 as Record<string, string[]> | undefined;
  if (jm) local.job_photos_v1 = Object.fromEntries(Object.entries(jm).map(([k, v]) => [k, (v ?? []).map(fn)]));
  const dr = local.field_draft_v1 as { photos?: string[] } | null | undefined;
  if (dr?.photos) local.field_draft_v1 = { ...dr, photos: dr.photos.map(fn) };
  const td = local.techdocs_v1 as { files?: { ref: string; mime: string }[] }[] | undefined;
  if (Array.isArray(td)) local.techdocs_v1 = td.map((d) => ({ ...d, files: (d.files ?? []).map((f) => (f.mime?.startsWith("image/") ? { ...f, ref: fn(f.ref) } : f)) }));
}

// tabelle di taratura salvate sul telefono: i loro PDF/Word viaggiano come i documenti tecnici
const CALS = "local_calibrations_v1";
function calsAsDocs(local: Record<string, unknown>): TechDoc[] {
  return ((local[CALS] as Record<string, string>[] | undefined) ?? []).filter((c) => c.local_ref).map((c) => ({ id: c.id, files: [{ ref: c.local_ref, name: c.file_name || "taratura.pdf", mime: c.mime || "application/pdf" }] }) as unknown as TechDoc);
}

async function readLocal(): Promise<Record<string, unknown>> {
  const out: Record<string, unknown> = {};
  for (const k of LOCAL_KEYS) {
    const v = await storage.getItem(k, null as never);
    if (v !== null && v !== undefined) out[k] = v;
  }
  // cronologia conversazioni Diesel AI: solo testo e proposte, senza le foto già elaborate
  for (const t of (out[AI_THREADS] as { id: string }[] | undefined) ?? []) {
    const msgs = (await storage.getItem(`ai_msgs_${t.id}`, null as never)) as Record<string, unknown>[] | null;
    if (Array.isArray(msgs)) out[`ai_msgs_${t.id}`] = msgs.map(({ image: _img, ...m }) => m);
  }
  return out;
}

// photos=false: backup veloce e leggero (dati senza il pacchetto foto/PDF)
export async function buildBackup(opts: { photos?: boolean } = {}): Promise<BackupFile> {
  const withPhotos = opts.photos !== false;
  const server = await localDump();
  const local = await readLocal();
  if (!lab("backupAi")) for (const k of Object.keys(local)) if (k === AI_THREADS || k.startsWith("ai_msgs_")) delete local[k]; // Lab: senza cronologia Diesel AI
  if (!withPhotos) for (const k of PHOTO_KEYS) delete local[k]; // non sovrascrive le foto già presenti sull'altro dispositivo
  const photo_files = withPhotos ? await exportPhotoFiles(photoRefs(local)) : {};
  const doc_files = withPhotos ? await exportTechFiles([...((local[TECH_KEY] as TechDoc[] | undefined) ?? []), ...calsAsDocs(local)]) : {};
  return { app: "dieseltech", version: 1, created_at: new Date().toISOString(), device: getPrefs().deviceName || undefined, server, local, photo_files, doc_files };
}

export function parseBackup(text: string, name = "File"): BackupFile {
  let data: BackupFile;
  try {
    data = JSON.parse(text) as BackupFile;
  } catch {
    throw new Error(`${name}: non è un file JSON valido`);
  }
  if (data?.app !== "dieseltech" || !data.local) throw new Error(`${name}: non è un file di backup dell'officina`);
  return data;
}

// --- anteprima: cosa verrebbe aggiunto / aggiornato su QUESTO dispositivo ---
export const COLLECTIONS: [string, string][] = [
  ["parts", "Ricambi"], ["customers", "Clienti"], ["jobs", "Lavori"], ["vehicles", "Mezzi"],
  ["invoices", "Fatture"], ["expenses", "Spese"], ["suppliers", "Fornitori"], ["vehicle_costs", "Rifornimenti e costi"],
];

export interface MergePreview {
  rows: { key: string; label: string; added: number; updated: number; same: number }[];
  photos: number;
  docs: number; // PDF/documenti tecnici nel file
  vehicles: string[]; // mezzi citati nei lavori del file e assenti dall'archivio mezzi (da riallineare)
  added: number;
  updated: number;
}

export async function previewMerge(files: BackupFile[]): Promise<MergePreview> {
  const mine = await localDump();
  const rows: MergePreview["rows"] = [];
  for (const [key, label] of COLLECTIONS) {
    const cur = new Map(dumpList(mine, key).map((x) => [String(x.id), x]));
    const seen = new Map<string, unknown>();
    for (const f of files) for (const x of f.server ? dumpList(f.server, key) : []) seen.set(String(x.id), x);
    let added = 0;
    let updated = 0;
    let same = 0;
    for (const [id, x] of seen) {
      const c = cur.get(id);
      if (!c) added++;
      else if (stamp(x) > stamp(c)) updated++;
      else same++;
    }
    if (added || updated || same) rows.push({ key, label, added, updated, same });
  }
  const photos = files.reduce((a, f) => a + Object.keys(f.photo_files ?? {}).length, 0);
  const docs = files.reduce((a, f) => a + Object.keys(f.doc_files ?? {}).length, 0);
  const nk = (x: unknown) => String(x ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const known = new Set([...(await myTractors()).map((t) => nk(t.name)), ...dumpList(mine, "vehicles").map((v) => nk(v.name))]);
  const vehicles = new Map<string, string>();
  for (const f of files) for (const j of f.server ? dumpList(f.server, "jobs") : []) {
    const name = String(j.vehicle ?? "").trim();
    if (name && !known.has(nk(name))) vehicles.set(nk(name), name);
  }
  return { rows, photos, docs, vehicles: [...vehicles.values()], added: rows.reduce((a, r) => a + r.added, 0), updated: rows.reduce((a, r) => a + r.updated, 0) };
}

// applica uno o più file (dal più vecchio al più recente)
export async function applyBackups(files: BackupFile[], merge: boolean) {
  const totals = { nuovi_ricambi: 0, nuovi_lavori: 0, tenuti: 0, ricambi: 0, clienti: 0, lavori: 0 };
  const sorted = [...files].sort((a, b) => a.created_at.localeCompare(b.created_at));
  for (const file of merge ? sorted : sorted.slice(-1)) {
    if (file.server) {
      const r = await restoreServerDumpLocally(file.server, merge);
      totals.nuovi_ricambi += r.nuovi_ricambi;
      totals.nuovi_lavori += r.nuovi_lavori;
      totals.tenuti += r.piu_recenti_tenuti;
      totals.ricambi = r.ricambi;
      totals.clienti = r.clienti;
      totals.lavori = r.lavori;
    }
    const local = { ...file.local };
    mapRefs(local, await importPhotoFiles(file.photo_files ?? {}));
    if (Array.isArray(local[TECH_KEY])) local[TECH_KEY] = await importTechFiles(file.doc_files ?? {}, local[TECH_KEY] as TechDoc[]);
    if (Array.isArray(local[CALS])) {
      const back = await importTechFiles(file.doc_files ?? {}, calsAsDocs(local));
      local[CALS] = (local[CALS] as Record<string, unknown>[]).map((c) => ({ ...c, local_ref: back.find((d) => d.id === c.id)?.files[0]?.ref ?? c.local_ref }));
    }
    for (const [k, v] of Object.entries(local)) {
      // il magazzino del file è già stato unito sopra: non lo riscrivo (eviterei doppioni)
      if (file.server && k.startsWith(`${WH}:`)) continue;
      await storage.setItem(k, (merge ? await mergeLocal(k, v) : v) as never);
    }
  }
  resetPhotoCache();
  return totals;
}
