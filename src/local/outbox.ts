// Lavori e clienti senza rete: le modifiche si salvano sul telefono (coda) e partono appena torna la connessione.
// Le copie salvate delle schermate (cache:/api/...) vengono aggiornate subito, così l'app mostra già la modifica.

import { storage } from "@/src/utils/storage";
import { ApiError, serverRequest } from "@/src/lib/api";
// import statici: su web un import() dinamico scarica un pezzo di bundle, che senza rete fallisce ("Failed to fetch")
import * as Warehouse from "@/src/local/warehouse";
import { localEnabled } from "@/src/local/store";

type Doc = Record<string, unknown> & { id: string };
type Line = { id: string; part_id: string; quantity: number; local?: boolean; name?: string; code?: string; warehouse?: string; unit_price?: number; pending?: boolean };
interface Op {
  id: string;
  method: string;
  path: string;
  body: Record<string, unknown> | null;
  tmp?: string; // id provvisorio dell'oggetto creato
  tmpLine?: string; // id provvisorio della riga ricambio aggiunta
  label: string;
  at: string;
}
export interface SyncError {
  label: string;
  message: string;
  at: string;
}

const Q_KEY = "offline_outbox_v1";
const MAP_KEY = "offline_idmap_v1";
const ERR_KEY = "offline_sync_errors_v1";
const IDX_KEY = "offline_cache_index_v1";
const TMP = "off_";

let queue: Op[] | null = null;
let idMap: Record<string, string> | null = null;
let errors: SyncError[] | null = null;
let index: string[] | null = null;
const listeners = new Set<() => void>();

const rand = () => Array.from({ length: 16 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
const nowIso = () => new Date().toISOString();

async function load() {
  if (queue === null) queue = ((await storage.getItem(Q_KEY, null as never)) as Op[] | null) ?? [];
  if (idMap === null) idMap = ((await storage.getItem(MAP_KEY, null as never)) as Record<string, string> | null) ?? {};
  if (errors === null) errors = ((await storage.getItem(ERR_KEY, null as never)) as SyncError[] | null) ?? [];
  if (index === null) index = ((await storage.getItem(IDX_KEY, null as never)) as string[] | null) ?? [];
}
async function persist() {
  await storage.setItem(Q_KEY, queue as never);
  await storage.setItem(MAP_KEY, idMap as never);
  await storage.setItem(ERR_KEY, errors as never);
  listeners.forEach((l) => l());
}

export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export async function status() {
  await load();
  return { pending: queue!.length, labels: queue!.map((o) => o.label), errors: errors! };
}
export async function clearErrors() {
  await load();
  errors = [];
  await persist();
}

// --- id provvisori -> id veri del server ---
export async function resolvePath(path: string): Promise<string> {
  if (!path.includes(TMP)) return path;
  await load();
  return path.replace(/off_[0-9a-f]{16}/g, (m) => idMap![m] ?? m);
}
function resolveDeep<T>(v: T): T {
  if (typeof v === "string") return ((idMap![v] ?? v) as unknown) as T;
  if (Array.isArray(v)) return v.map(resolveDeep) as unknown as T;
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, resolveDeep(x)])) as T;
  return v;
}

// --- copie salvate delle schermate ---
// riepilogo Home/Campo senza server, calcolato dai lavori salvati sul telefono
export async function offlineDashboard() {
  const cachedStats = ((await storage.getItem("cache:/api/stats/dashboard", null as never)) as Record<string, unknown> | null) ?? {};
  const jobs = ((await storage.getItem("cache:/api/jobs", null as never)) as Record<string, unknown>[] | null) ?? [];
  const pick = (j: Record<string, unknown>) => ({
    id: String(j.id), customer_name: String(j.customer_name ?? ""), customer_kind: j.customer_kind as string | undefined, vehicle: String(j.vehicle ?? ""),
    description: String(j.description ?? ""), notes: String(j.notes ?? ""), work_type: String(j.work_type ?? ""), updated_at: (j.updated_at as string) ?? null, scheduled_date: (j.scheduled_date as string) ?? null, status: String(j.status ?? ""),
  });
  const by = (a: { updated_at: string | null }, b: { updated_at: string | null }) => String(b.updated_at ?? "").localeCompare(String(a.updated_at ?? ""));
  const sospesi = jobs.filter((j) => j.status === "in_sospeso").map(pick).sort(by);
  const prossimi = jobs.filter((j) => ["da_fare", "in_corso", "collaudo"].includes(String(j.status))).map(pick).sort((a, b) => String(a.scheduled_date ?? "9").localeCompare(String(b.scheduled_date ?? "9"))).slice(0, 10);
  const n = new Date();
  const today = `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, "0")}-${String(n.getDate()).padStart(2, "0")}`; // giorno locale, non UTC
  return {
    inventario_furgone: [], scorte_basse: [], scorte_basse_count: 0, scadenze: [], ...cachedStats,
    lavori_sospesi: sospesi, prossimi_lavori: prossimi, lavori_oggi: jobs.filter((j) => String(j.scheduled_date ?? "").startsWith(today)).length,
  };
}

export async function rememberCache(path: string) {
  if (!/^\/api\/(jobs|customers|parts|invoices|expenses)/.test(path)) return;
  await load();
  if (index!.includes(path)) return;
  index!.push(path);
  await storage.setItem(IDX_KEY, index as never);
}
const getC = async <T,>(path: string) => (await storage.getItem(`cache:${path}`, null as never)) as T | null;
const setC = async (path: string, v: unknown) => {
  await storage.setItem(`cache:${path}`, v as never);
  await rememberCache(path);
};
const listPaths = (base: string) => index!.filter((p) => p === base || p.startsWith(`${base}?`));
const query = (p: string) => new URLSearchParams(p.split("?")[1] ?? "");

type Res = "jobs" | "customers" | "invoices" | "expenses";
type Base = `/api/${Res}`;
const itemsOf = (v: unknown): Doc[] | null =>
  Array.isArray(v) ? (v as Doc[]) : v && typeof v === "object" && Array.isArray((v as { items?: unknown }).items) ? ((v as { items: Doc[] }).items) : null;

function fitsList(base: Base, p: string, doc: Doc) {
  const q = query(p);
  if (q.get("search")) return false;
  if (q.get("customer_id") && q.get("customer_id") !== doc.customer_id) return false;
  const st = q.get("status");
  if (base === "/api/jobs") return !st || st === "tutti" || st === doc.status;
  if (base === "/api/expenses") return !st || (st === "da_pagare" ? !doc.paid : st === "pagate" ? !!doc.paid : true);
  if (base === "/api/invoices") return !st || st === "tutte" || st === doc.status;
  return true;
}

async function upsertInLists(base: Base, doc: Doc, isNew: boolean) {
  for (const p of listPaths(base)) {
    const v = await getC<unknown>(p);
    const list = itemsOf(v);
    if (!list) continue;
    const fits = fitsList(base, p, doc);
    const i = list.findIndex((x) => x.id === doc.id);
    if (i >= 0 && fits) list[i] = doc;
    else if (i >= 0) list.splice(i, 1);
    else if (isNew && fits) list.unshift(doc);
    await setC(p, v);
  }
  await setC(`${base}/${doc.id}`, doc);
}
async function removeFromLists(base: Base, id: string) {
  for (const p of listPaths(base)) {
    const v = await getC<unknown>(p);
    const list = itemsOf(v);
    if (!list) continue;
    const i = list.findIndex((x) => x.id === id);
    if (i >= 0) list.splice(i, 1);
    await setC(p, v);
  }
  await storage.removeItem(`cache:${base}/${id}`);
}
async function findCached(base: Base, id: string): Promise<Doc | null> {
  const d = await getC<Doc>(`${base}/${id}`);
  if (d) return d;
  for (const p of listPaths(base)) {
    const hit = itemsOf(await getC<unknown>(p))?.find((x) => x.id === id);
    if (hit) return hit;
  }
  return null;
}
async function findCachedPart(id: string): Promise<Doc | null> {
  for (const p of index!.filter((x) => x.startsWith("/api/parts"))) {
    const v = await getC<Doc | Doc[]>(p);
    const hit = Array.isArray(v) ? v.find((x) => x.id === id) : v?.id === id ? v : null;
    if (hit) return hit;
  }
  return null;
}
async function adjustCachedPart(id: string, delta: number) {
  for (const p of index!.filter((x) => x.startsWith("/api/parts"))) {
    const v = await getC<Doc | Doc[]>(p);
    const items = Array.isArray(v) ? v : v ? [v] : [];
    let hit = false;
    for (const x of items) if (x.id === id) {
      x.quantity = Math.round(((Number(x.quantity) || 0) + delta) * 100) / 100;
      hit = true;
    }
    if (hit) await setC(p, v);
  }
}

// --- quali operazioni possono aspettare la rete ---
const RULES: { re: RegExp; method: string }[] = [
  { re: /^\/api\/customers$/, method: "POST" },
  { re: /^\/api\/customers\/[^/?]+$/, method: "PATCH" },
  { re: /^\/api\/customers\/[^/?]+$/, method: "DELETE" },
  { re: /^\/api\/jobs$/, method: "POST" },
  { re: /^\/api\/jobs\/[^/?]+$/, method: "PATCH" },
  { re: /^\/api\/jobs\/[^/?]+$/, method: "DELETE" },
  { re: /^\/api\/jobs\/[^/?]+\/parts$/, method: "POST" },
  { re: /^\/api\/jobs\/[^/?]+\/parts\/[^/?]+$/, method: "DELETE" },
  { re: /^\/api\/invoices$/, method: "POST" },
  { re: /^\/api\/invoices\/[^/?]+$/, method: "PATCH" },
  { re: /^\/api\/invoices\/[^/?]+$/, method: "DELETE" },
  { re: /^\/api\/invoices\/[^/?]+\/payments$/, method: "POST" },
  { re: /^\/api\/expenses$/, method: "POST" },
  { re: /^\/api\/expenses\/[^/?]+$/, method: "PATCH" },
  { re: /^\/api\/expenses\/[^/?]+$/, method: "DELETE" },
  { re: /^\/api\/expenses\/[^/?]+\/pay$/, method: "POST" },
  { re: /^\/api\/vehicles\/[^/?]+\/costs$/, method: "POST" },
  { re: /^\/api\/cash\/moves$/, method: "POST" },
  { re: /^\/api\/cash\/reminders$/, method: "POST" },
];
export function canQueue(method: string, path: string) {
  return RULES.some((r) => r.method === method && r.re.test(path));
}
export async function mustQueue(path: string, bodyText: string) {
  await load();
  // con modifiche ancora in coda l'ordine conta: anche le successive passano dalla coda
  return queue!.length > 0 || /off_[0-9a-f]{16}/.test(path + bodyText);
}

// sostituisce gli id provvisori già inviati con quelli veri (percorso e corpo)
export async function resolveRequest(path: string, bodyText: string | undefined) {
  if (!(path + (bodyText ?? "")).includes(TMP)) return { path, bodyText };
  await load();
  return { path: await resolvePath(path), bodyText: bodyText ? JSON.stringify(resolveDeep(JSON.parse(bodyText))) : bodyText };
}

export async function hasPending() {
  await load();
  return queue!.length > 0;
}

type User = { name?: string; email?: string } | null;

// Salva l'operazione in coda, aggiorna le copie e restituisce il risultato che darebbe il server.
// localOnly: nessun server (o record presente solo sul telefono): la modifica è definitiva sul telefono, niente coda d'invio
export async function enqueue(method: string, path: string, body: Record<string, unknown> | null, user: User, localOnly = false): Promise<unknown> {
  await load();
  const flag = localOnly ? false : true;
  const op: Op = { id: rand(), method, path, body, label: "", at: nowIso() };
  const seg = path.split("/"); // ["", "api", "jobs", id, "parts", line]
  // rifornimenti, movimenti di cassa e promemoria: solo in coda (le schermate si aggiornano all'invio)
  if (seg[2] === "vehicles" || seg[2] === "cash") {
    op.label = seg[2] === "vehicles" ? `Rifornimento ${body?.amount ?? ""} €` : seg[3] === "moves" ? `${body?.kind === "incasso" ? "Incasso" : "Spesa"} ${body?.amount ?? ""} € cassa` : `Promemoria ${body?.text ?? ""}`;
    queue!.push(op);
    await persist();
    return { ...body, id: TMP + rand(), pending: true };
  }
  const res = seg[2] as Res;
  const base = `/api/${res}` as Base;
  const id = seg[3];
  let result: unknown = null;
  const NAMES: Record<Res, string> = { jobs: "lavoro", customers: "cliente", invoices: "fattura", expenses: "spesa" };
  const who = (d: Doc | null) => String((res === "customers" ? d?.name : res === "expenses" ? d?.title || d?.category : res === "invoices" ? d?.number || d?.customer_name : d?.customer_name) ?? "");
  const today = new Date().toISOString().slice(0, 10);

  if (method === "POST" && !id) {
    const tmp = TMP + rand();
    op.tmp = tmp;
    const t = nowIso();
    let doc: Doc;
    if (res === "customers") {
      doc = { company: "", phone: "", email: "", piva: "", address: "", notes: "", ...body, id: tmp, created_at: t, spent: 0, pending: flag };
    } else if (res === "jobs") {
      const cust = await findCached("/api/customers", String(body?.customer_id));
      doc = {
        vehicle: "", plate: "", work_type: "altro", description: "", scheduled_date: null, priority: "normale", price: 0, notes: "", pump_code: "",
        fault: "", error_codes: [], solution: "", labor_hours: null, external_costs: 0, parts: [], needed_parts: [], bench_photos: [], invoice_id: null,
        ...body, id: tmp, customer_name: String(cust?.name ?? ""), status: "da_fare", created_at: t, updated_at: t, pending: flag,
      };
    } else if (res === "invoices") {
      if (!(Number(body?.amount) > 0)) throw new ApiError("L'importo deve essere maggiore di zero", 400);
      const cust = body?.customer_id ? await findCached("/api/customers", String(body.customer_id)) : null;
      const due = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
      doc = {
        notes: "", ...body, id: tmp, number: String(body?.number || "Provvisoria"), customer_id: body?.customer_id || null,
        customer_name: String(cust?.name || body?.customer_name || "Cliente occasionale"), issue_date: body?.issue_date || today, due_date: body?.due_date || due,
        amount: Math.round(Number(body?.amount) * 100) / 100, paid_amount: 0, status: "in_attesa", payments: [], job_id: null, created_at: t, pending: flag,
      };
    } else {
      doc = { title: "", notes: "", supplier: "", recurrence: "none", ...body, id: tmp, paid: !!body?.paid, paid_date: body?.paid ? today : null, has_attachment: false, created_at: t, pending: flag };
    }
    op.label = `Nuovo ${NAMES[res]} ${who(doc)}`.trim().replace("Nuovo fattura", "Nuova fattura").replace("Nuovo spesa", "Nuova spesa");
    await upsertInLists(base, doc, true);
    result = doc;
  } else if (method === "PATCH") {
    const cur = await findCached(base, id);
    if (!cur) throw new ApiError("Senza rete: apri prima la scheda quando sei online", 0);
    const doc: Doc = { ...cur, ...body, id, updated_at: nowIso(), pending: flag };
    if ((res === "jobs" || res === "invoices") && body?.customer_id && body.customer_id !== cur.customer_id) {
      doc.customer_name = String((await findCached("/api/customers", String(body.customer_id)))?.name ?? cur.customer_name ?? "");
    }
    op.label = `Modifica ${NAMES[res]} ${who(doc)}`.trim();
    await upsertInLists(base, doc, false);
    result = doc;
  } else if (method === "DELETE" && seg.length === 4) {
    const cur = await findCached(base, id);
    op.label = `Elimina ${NAMES[res]} ${who(cur)}`.trim();
    if (res === "jobs" && cur && !cur.invoice_id) await returnLines(cur, (cur.parts as Line[]) ?? [], user);
    await removeFromLists(base, id);
    result = null;
  } else if (res === "invoices" && seg[4] === "payments") {
    const cur = await findCached(base, id);
    if (!cur) throw new ApiError("Senza rete: apri prima la fattura quando sei online", 0);
    const amount = Math.round(Number(body?.amount) * 100) / 100;
    const residuo = Math.round((Number(cur.amount) - Number(cur.paid_amount || 0)) * 100) / 100;
    if (!(amount > 0)) throw new ApiError("L'importo deve essere maggiore di zero", 400);
    if (amount > residuo + 0.005) throw new ApiError(`L'importo supera il saldo residuo (€ ${residuo.toFixed(2)})`, 400);
    const paid = Math.round((Number(cur.paid_amount || 0) + amount) * 100) / 100;
    const payments = [...((cur.payments as Doc[]) ?? []), { id: TMP + rand(), amount, date: body?.date || today, method: body?.method, note: body?.note ?? "" }];
    const doc: Doc = { ...cur, payments, paid_amount: paid, status: paid >= Number(cur.amount) - 0.005 ? "pagata" : cur.status, pending: flag };
    op.label = `Incasso ${amount.toFixed(2)} € fattura ${who(cur)}`.trim();
    await upsertInLists(base, doc, false);
    result = doc;
  } else if (res === "expenses" && seg[4] === "pay") {
    const cur = await findCached(base, id);
    if (!cur) throw new ApiError("Senza rete: apri prima le spese quando sei online", 0);
    if (cur.paid) throw new ApiError("Spesa già pagata", 409);
    const doc: Doc = { ...cur, paid: true, paid_date: today, pending: flag };
    op.label = `Pagata spesa ${who(cur)}`.trim();
    await upsertInLists(base, doc, false);
    result = { expense: doc, next: null }; // la prossima scadenza delle ricorrenti la crea il server all'invio
  } else if (seg[4] === "parts") {
    const job = await findCached("/api/jobs", id);
    if (!job) throw new ApiError("Senza rete: apri prima il lavoro quando sei online", 0);
    if (job.invoice_id) throw new ApiError("Lavoro già fatturato: non puoi modificare i ricambi", 400);
    const lines = [...(((job.parts as Line[]) ?? []) as Line[])];
    if (method === "POST") {
      const partId = String(body?.part_id);
      const qty = Number(body?.quantity);
      const L = Warehouse;
      let line: Line;
      if (await localEnabled()) {
        try {
          const local = await L.localJobPart(job, partId, qty, user as never);
          op.body = { ...body, local };
          line = { id: "", part_id: partId, quantity: qty, local: true, ...local };
        } catch (e) {
          throw new ApiError(e instanceof Error ? e.message : "Errore", 400);
        }
      } else {
        const p = await findCachedPart(partId);
        if (p && Number(p.quantity) < qty) throw new ApiError(`Giacenza insufficiente: disponibili ${p.quantity} pz`, 400);
        await adjustCachedPart(partId, -qty);
        line = { id: "", part_id: partId, quantity: qty, name: String(p?.name ?? "Ricambio"), code: String(p?.code ?? ""), warehouse: p?.vehicle_id ? "Furgone" : "Officina", unit_price: Number(p?.sale_price ?? 0) };
      }
      line.id = TMP + rand();
      line.pending = flag;
      op.tmpLine = line.id;
      lines.push(line);
      op.label = `Ricambio ${line.name} → lavoro ${job.customer_name ?? ""}`.trim();
    } else {
      const lineId = seg[5];
      const line = lines.find((l) => l.id === lineId);
      if (!line) throw new ApiError("Ricambio non trovato nel lavoro", 404);
      await returnLines(job, [line], user);
      lines.splice(lines.indexOf(line), 1);
      op.label = `Togli ${line.name ?? "ricambio"} dal lavoro ${job.customer_name ?? ""}`.trim();
    }
    const doc: Doc = { ...job, parts: lines, pending: flag };
    await upsertInLists("/api/jobs", doc, false);
    result = doc;
  }
  if (localOnly) {
    // senza server: il numero provvisorio diventa definitivo e resta sul telefono (segnato come "unito" per non sparire)
    if (result && typeof result === "object" && "id" in (result as Doc)) {
      const d = result as Doc;
      d._merged = true;
      await upsertInLists(base, d, false);
    }
    listeners.forEach((l) => l());
    return result;
  }
  queue!.push(op);
  await persist();
  return result;
}

async function returnLines(job: Doc, lines: Line[], user: User) {
  const L = Warehouse;
  for (const l of lines) {
    if (l.local) await L.localJobPartReturn(job, l, user as never);
    else await adjustCachedPart(l.part_id, l.quantity);
  }
}

// --- invio al server ---
let flushing: Promise<number> | null = null;
export function flush(): Promise<number> {
  if (!flushing) flushing = doFlush().finally(() => (flushing = null));
  return flushing;
}
async function doFlush(): Promise<number> {
  await load();
  let sent = 0;
  while (queue!.length) {
    const op = queue![0];
    const path = await resolvePath(op.path);
    try {
      const value = await serverRequest<Doc | null>(path, { method: op.method, body: op.body ? JSON.stringify(resolveDeep(op.body)) : undefined });
      if (op.tmp && value?.id) {
        idMap![op.tmp] = value.id;
        // la copia col numero provvisorio non serve più: le letture usano già l'id vero
        await storage.removeItem(`cache:${op.path.split("?")[0]}/${op.tmp}`);
      }
      if (op.tmpLine && value) {
        const parts = (value.parts as Line[]) ?? [];
        const last = parts[parts.length - 1];
        if (last) idMap![op.tmpLine] = last.id;
      }
      sent++;
    } catch (e) {
      const st = e instanceof ApiError ? e.status : 0;
      // senza rete, sessione scaduta o server momentaneamente in difficoltà: riprovo dopo
      if (st === 0 || st === 401 || st === 408 || st === 429 || st >= 500) break;
      // il server rifiuta (es. giacenza finita): scarto e lo segnalo
      errors!.unshift({ label: op.label, message: e instanceof Error ? e.message : "Errore", at: nowIso() });
      errors!.length = Math.min(errors!.length, 20);
      sent++; // conta come elaborata: le schermate vanno ricaricate
    }
    queue!.shift();
    await persist();
  }
  return sent;
}
