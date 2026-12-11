// Funzioni che prima chiedevano il server, ora calcolate e salvate sul telefono (offline-first):
// Olio e filtri, Economia, Piano spese, Tarature correnti. Con il server raggiungibile si usa il server
// e i dati del telefono vengono uniti; senza server tutto funziona qui, senza avvisi.
import { storage } from "@/src/utils/storage";
import { db } from "@/src/local/store";

type Rec = Record<string, unknown>;
type User = { name?: string; email?: string } | null;
const WASTE = "local_waste_v1";
const CALS = "local_calibrations_v1";
const rid = (p: string) => `${p}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
const num = (v: unknown) => (typeof v === "number" ? v : Number(v) || 0);
const r2 = (n: number) => Math.round(n * 100) / 100;
const today = () => {
  const d = new Date(); // data locale (non UTC)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const cache = async <T>(p: string, d: T): Promise<T> => ((await storage.getItem(`cache:${p}`, null as never)) as T | null) ?? d;
const list = (v: unknown): Rec[] => (Array.isArray(v) ? v : ((v as { items?: Rec[] } | null)?.items ?? [])) as Rec[];

export class OfflineError extends Error {
  status = 400;
}

export const isOfflineRoute = (path: string) => /^\/api\/(cash(\/|$|\?)|waste(\/|$|\?)|stats\/economics|expenses\/plan|calibrations(\?|$|\/(?!.*\/file)))/.test(path);

// ---------------- Olio e filtri ----------------
interface WasteLocal { entries: Rec[]; company?: string; phone?: string; seeded?: boolean }
async function wasteDb(): Promise<WasteLocal> {
  const w = ((await storage.getItem(WASTE, null as never)) as WasteLocal | null) ?? { entries: [] };
  if (!w.seeded) {
    // prima volta: parto dall'ultima copia scaricata dal server
    const c = await cache<Rec | null>("/api/waste", null);
    const known = new Set(w.entries.map((e) => String(e.id)));
    for (const e of list((c as { entries?: Rec[] } | null)?.entries ?? [])) if (!known.has(String(e.id))) w.entries.push(e);
    w.company = w.company ?? (c?.company as string | undefined);
    w.phone = w.phone ?? (c?.company_phone as string | undefined);
    w.seeded = true;
    await storage.setItem(WASTE, w as never);
  }
  return w;
}
function wasteStatus(w: WasteLocal) {
  const entries = [...w.entries].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  const stock = { olio: 0, filtri: 0 } as Record<string, number>;
  for (const e of entries) stock[String(e.waste)] = r2((stock[String(e.waste)] ?? 0) + (e.kind === "carico" ? num(e.quantity) : -num(e.quantity)));
  const last = entries.find((e) => e.kind === "scarico");
  const next = last ? new Date(Date.parse(String(last.date)) + 120 * 86400000).toISOString().slice(0, 10) : null;
  return { entries, stock, last_pickup: last ? last.date : null, next_pickup: next, company: w.company || (last?.company as string) || "Ecologia de Vita", company_phone: w.phone ?? "" };
}
// dal server: tengo anche le registrazioni fatte sul telefono
export async function wasteWithServer(server: Rec) {
  const w = await wasteDb();
  const local = w.entries.filter((e) => String(e.id).startsWith("wl_"));
  w.entries = [...list((server.entries as Rec[]) ?? []), ...local];
  w.company = (server.company as string) || w.company;
  w.phone = (server.company_phone as string) || w.phone;
  await storage.setItem(WASTE, w as never);
  return wasteStatus(w);
}
async function wasteLocal(method: string, path: string, b: Rec | null, user: User) {
  const w = await wasteDb();
  if (method === "PUT" && path.endsWith("/contact")) {
    if (String(b?.phone ?? "").replace(/\D/g, "").length < 6) throw new OfflineError("Numero di telefono non valido");
    w.company = String(b?.company || "Ecologia de Vita");
    w.phone = String(b?.phone ?? "");
  } else if (method === "POST") {
    const qty = num(b?.quantity);
    const date = String(b?.date ?? "");
    if (!(qty > 0)) throw new OfflineError("Quantità non valida");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new OfflineError("Data non valida (AAAA-MM-GG)");
    if (date > today()) throw new OfflineError("La data non può essere futura");
    if (b?.kind === "scarico") {
      const stock = wasteStatus(w).stock[String(b?.waste)] ?? 0;
      if (qty > stock + 0.001) throw new OfflineError(`In deposito ci sono solo ${stock} ${b?.waste === "olio" ? "L" : "kg"}: registra prima il carico`);
    }
    w.entries.push({ id: rid("wl"), kind: b?.kind, waste: b?.waste, quantity: qty, date, fir: String(b?.fir ?? "").trim(), company: String(b?.company || "Ecologia de Vita").trim(), notes: String(b?.notes ?? ""), user_name: user?.name || user?.email || "", created_at: new Date().toISOString() });
  } else if (method === "DELETE") {
    const id = path.split("/").pop();
    const n = w.entries.length;
    w.entries = w.entries.filter((e) => String(e.id) !== id);
    if (w.entries.length === n) throw new OfflineError("Registrazione non trovata");
  }
  await storage.setItem(WASTE, w as never);
  return wasteStatus(w);
}

// ---------------- Economia ----------------
const mAdd = (m: string, k: number) => {
  const d = new Date(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
async function economicsLocal(q: URLSearchParams) {
  const cur = new Date().toISOString().slice(0, 7);
  const end = /^\d{4}-\d{2}/.test(q.get("end") ?? "") ? q.get("end")!.slice(0, 7) : cur;
  const start = /^\d{4}-\d{2}/.test(q.get("start") ?? "") ? q.get("start")!.slice(0, 7) : mAdd(end, -5);
  const months: string[] = [];
  for (let m = start; m <= end && months.length < 36; m = mAdd(m, 1)) months.push(m);
  const cid = q.get("customer_id") ?? "";
  const wt = q.get("work_type") ?? "";
  const ist = q.get("invoice_status") ?? "";
  const td = today();
  const invStatus = (i: Rec) => (num(i.paid_amount) >= num(i.amount) - 0.005 ? "pagata" : String(i.due_date ?? "") && String(i.due_date) < td ? "scaduta" : "da_pagare");
  const invoices = list(await cache("/api/invoices", [])).filter((i) => !i.deleted_at && (!cid || i.customer_id === cid) && (!ist || (i.status ?? invStatus(i)) === ist));
  const settings = await cache<Rec | null>("/api/settings", null);
  const hourly = num(String(settings?.hourly_cost ?? "").replace(",", "."));
  const d = await db();
  const cost = new Map(d.parts.map((p) => [p.id, p.purchase_price]));
  const jobs = list(await cache("/api/jobs", [])).filter((j) => !j.deleted_at && num(j.price) > 0 && (!cid || j.customer_id === cid) && (!wt || j.work_type === wt));
  const allm = jobs.map((j) => {
    const missing: string[] = [];
    let parts = 0;
    for (const l of (j.parts as Rec[] | undefined) ?? []) {
      const c = cost.get(String(l.part_id)) || num(l.purchase_price);
      if (!c) missing.push(`costo di ${String(l.name ?? "ricambio")}`);
      parts += (c || 0) * num(l.quantity);
    }
    const hours = j.labor_hours as number | null | undefined;
    if (hours == null) missing.push("ore di manodopera");
    else if (!hourly) missing.push("costo orario nelle impostazioni");
    const labor = num(hours) * hourly;
    const price = num(j.price);
    const margin = r2(price - parts - num(j.external_costs) - labor);
    const month = String(j.scheduled_date || j.created_at || "").slice(0, 7);
    return { job_id: String(j.id), customer_id: j.customer_id, customer_name: String(j.customer_name ?? ""), vehicle: String(j.vehicle ?? ""), work_type: String(j.work_type ?? "altro"), status: j.status, month, price: r2(price), parts_cost: r2(parts), external_costs: r2(num(j.external_costs)), labor_cost: r2(labor), margin, margin_pct: price ? Math.round((margin / price) * 1000) / 10 : null, complete: !missing.length, missing };
  });
  const margins = allm.filter((x) => x.month >= start && x.month <= end);
  const msum = (rows: typeof allm) => ({ jobs: rows.length, ricavi: r2(rows.reduce((a, r) => a + r.price, 0)), margine: r2(rows.reduce((a, r) => a + r.margin, 0)), incompleti: rows.filter((r) => !r.complete).length });
  const ms = (mm: string) => {
    const iss = invoices.filter((i) => String(i.issue_date ?? "").startsWith(mm));
    return {
      month: mm,
      emesso: r2(iss.reduce((a, i) => a + num(i.amount), 0)),
      incassato: r2(invoices.reduce((a, i) => a + ((i.payments as Rec[] | undefined) ?? []).filter((p) => String(p.date ?? "").startsWith(mm)).reduce((s, p) => s + num(p.amount), 0), 0)),
      da_incassare: r2(iss.reduce((a, i) => a + Math.max(num(i.amount) - num(i.paid_amount), 0), 0)),
    };
  };
  const series = months.map((mm) => {
    const s = msum(margins.filter((x) => x.month === mm));
    return { ...ms(mm), margine_jobs: s.jobs, margine_ricavi: s.ricavi, margine_margine: s.margine, margine_incompleti: s.incompleti };
  });
  const prev = mAdd(cur, -1);
  const byType = new Map<string, typeof allm>();
  for (const x of margins) byType.set(x.work_type, [...(byType.get(x.work_type) ?? []), x]);
  const since = new Date(Date.now() - 120 * 86400000).toISOString();
  const moved = new Set(d.moves.filter((m) => String(m.created_at ?? "") >= since && num(m.quantity) < 0).map((m) => String(m.part_id)));
  const stale = d.parts.filter((p) => !p.deleted_at && p.quantity > 0 && p.created_at < since && !moved.has(p.id)).map((p) => ({ id: p.id, name: p.name, code: p.code, quantity: p.quantity, value: r2(p.quantity * (p.purchase_price || 0)) })).sort((a, b) => b.value - a.value);
  const slow = new Map<string, { customer_id: string; customer_name: string; overdue: number; max_days: number; invoices: number }>();
  for (const i of invoices) {
    const res = Math.max(num(i.amount) - num(i.paid_amount), 0);
    const due = String(i.due_date ?? "");
    if (res > 0 && due && due < td) {
      const k = String(i.customer_id ?? i.customer_name);
      const c = slow.get(k) ?? { customer_id: String(i.customer_id ?? ""), customer_name: String(i.customer_name ?? ""), overdue: 0, max_days: 0, invoices: 0 };
      c.overdue = r2(c.overdue + res);
      c.invoices += 1;
      c.max_days = Math.max(c.max_days, Math.floor((Date.now() - Date.parse(due.slice(0, 10))) / 86400000));
      slow.set(k, c);
    }
  }
  const ranked = [...margins].sort((a, b) => b.margin - a.margin);
  return {
    start, end, series,
    compare: { current: { ...ms(cur), ...msum(allm.filter((x) => x.month === cur)) }, previous: { ...ms(prev), ...msum(allm.filter((x) => x.month === prev)) } },
    totals: msum(margins),
    by_work_type: [...byType.entries()].map(([work_type, v]) => ({ work_type, ...msum(v) })).sort((a, b) => b.margine - a.margine),
    top_jobs: ranked.slice(0, 5),
    low_jobs: [...margins].sort((a, b) => a.margin - b.margin).filter((r) => r.margin < 0 || (r.margin_pct !== null && r.margin_pct < 20)).slice(0, 8),
    stale_parts: stale.slice(0, 10),
    slow_payers: [...slow.values()].sort((a, b) => b.overdue - a.overdue).slice(0, 8),
    jobs: ranked.slice(0, 200),
  };
}

// ---------------- Piano spese ----------------
const STEP: Record<string, number> = { monthly: 1, mensile: 1, bimonthly: 2, bimestrale: 2, quarterly: 3, trimestrale: 3, semiannual: 6, semestrale: 6, yearly: 12, annual: 12, annuale: 12 };
const addMonths = (iso: string, k: number) => {
  const [y, m, d] = iso.split("-").map(Number);
  const last = new Date(y, m - 1 + k + 1, 0).getDate();
  const t = new Date(y, m - 1 + k, Math.min(d, last));
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
async function planLocal(q: URLSearchParams) {
  const y = Number(q.get("year")) || new Date().getFullYear();
  const start = `${y}-01-01`;
  const end = `${y}-12-31`;
  const td = today();
  const items: Rec[] = [];
  for (const e of list(await cache("/api/expenses", { items: [] }))) {
    const due = String(e.due_date ?? "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due > end || e.deleted_at) continue;
    const base = { expense_id: String(e.id), category: String(e.category ?? ""), title: String(e.title ?? ""), supplier: String(e.supplier ?? ""), amount: r2(num(e.amount)), recurrence: String(e.recurrence ?? "none"), from_invoice: !!e.sinv_id };
    if (due >= start) items.push({ ...base, due_date: due, status: e.paid ? "pagata" : due < td ? "scaduta" : "da_pagare", projected: false });
    const step = STEP[String(e.recurrence ?? "none")] ?? 0;
    if (step && !e.paid) {
      for (let k = 1; k < 400; k++) {
        const nd = addMonths(due, step * k);
        if (nd > end) break;
        if (nd >= start) items.push({ ...base, due_date: nd, status: nd < td ? "scaduta" : "prevista", projected: true });
      }
    }
  }
  items.sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)));
  const months = Array.from({ length: 12 }, (_, i) => {
    const key = `${y}-${String(i + 1).padStart(2, "0")}`;
    const mi = items.filter((it) => String(it.due_date).startsWith(key));
    const sum = (f: (s: string) => boolean) => r2(mi.filter((it) => f(String(it.status))).reduce((a, it) => a + num(it.amount), 0));
    return { month: i + 1, pagata: sum((s) => s === "pagata"), da_pagare: sum((s) => s === "da_pagare" || s === "scaduta"), prevista: sum((s) => s === "prevista") };
  });
  const tot = { pagata: r2(months.reduce((a, m) => a + m.pagata, 0)), da_pagare: r2(months.reduce((a, m) => a + m.da_pagare, 0)), prevista: r2(months.reduce((a, m) => a + m.prevista, 0)) };
  return { year: y, months, totals: { ...tot, anno: r2(tot.pagata + tot.da_pagare + tot.prevista) }, items };
}

// ---------------- Tarature correnti (tabelle PDF/Word) ----------------
export interface LocalCal { id: string; pump_code: string; title: string; brand: string; notes: string; file_name: string; mime: string; size: number; local_ref: string; created_at: string; updated_at: string; deleted_at?: string | null }
export const listCalsLocal = async () => (((await storage.getItem(CALS, null as never)) as LocalCal[] | null) ?? []).filter((c) => !c.deleted_at);
const codeKey = (c: string) => c.replace(/[\d]+/g, (m) => m.padStart(12, "0")).toUpperCase();
export async function saveCalLocal(id: string | null, b: Partial<LocalCal>): Promise<LocalCal> {
  const all = ((await storage.getItem(CALS, null as never)) as LocalCal[] | null) ?? [];
  const now = new Date().toISOString();
  const code = String(b.pump_code ?? "").replace(/\s+/g, "").toUpperCase();
  if (!code) throw new OfflineError("Inserisci il codice pompa");
  const i = id ? all.findIndex((c) => c.id === id) : -1;
  const base: LocalCal = { id: rid("cal"), pump_code: code, title: "", brand: "", notes: "", file_name: "", mime: "application/pdf", size: 0, local_ref: "", created_at: now, updated_at: now };
  const next = { ...(i >= 0 ? all[i] : base), ...Object.fromEntries(Object.entries(b).filter(([, v]) => v !== undefined)), pump_code: code, updated_at: now } as LocalCal;
  if (i >= 0) all[i] = next;
  else all.push(next);
  await storage.setItem(CALS, all as never);
  return next;
}
// copie locali di tabelle del server (modificate senza rete) prendono il posto di quelle del server
export async function calsWithServer(server: Rec[]) {
  const loc = ((await storage.getItem(CALS, null as never)) as LocalCal[] | null) ?? [];
  const byId = new Map(server.map((s) => [String(s.id), s]));
  for (const l of loc) {
    if (l.deleted_at) byId.delete(l.id);
    else byId.set(l.id, { ...(byId.get(l.id) ?? {}), ...l });
  }
  return [...byId.values()].sort((a, b) => codeKey(String(a.pump_code ?? "")).localeCompare(codeKey(String(b.pump_code ?? ""))));
}
async function calsLocal(method: string, path: string, q: URLSearchParams) {
  const id = path.split("?")[0].split("/")[3];
  if (method === "DELETE" && id) {
    const all = ((await storage.getItem(CALS, null as never)) as LocalCal[] | null) ?? [];
    const i = all.findIndex((c) => c.id === id);
    const now = new Date().toISOString();
    if (i >= 0) all[i] = { ...all[i], deleted_at: now, updated_at: now };
    else all.push({ id, pump_code: "-", title: "", brand: "", notes: "", file_name: "", mime: "", size: 0, local_ref: "", created_at: now, updated_at: now, deleted_at: now }); // tabella del server: nascosta qui
    await storage.setItem(CALS, all as never);
    return null;
  }
  let rows = await calsWithServer(list(await cache("/api/calibrations", [])));
  const pc = (q.get("pump_code") ?? "").replace(/\s+/g, "").toUpperCase();
  if (pc) rows = rows.filter((r) => r.pump_code === pc);
  const s = (q.get("search") ?? "").toLowerCase();
  if (s) rows = rows.filter((r) => [r.pump_code, r.title, r.brand, r.notes].join(" ").toLowerCase().includes(s));
  return rows;
}

// ---------------- Cassa e portafogli ----------------
const CASH = "local_cash_v1";
interface CashLocal { base: { portafoglio: number; cassa: number }; since: string | null; moves: Rec[]; reminders: Rec[]; srvMoves: Rec[]; srvReminders: Rec[]; srvOwed: number; seeded?: boolean }
const cashSave = (c: CashLocal) => storage.setItem(CASH, c as never);
function cashServer(c: CashLocal, s: Rec) {
  c.base = { portafoglio: num(s.portafoglio), cassa: num(s.cassa) };
  c.srvMoves = list(s.moves);
  c.srvReminders = list(s.reminders);
  const p = s.proposal as Rec | null;
  c.srvOwed = p ? (p.direction === "cassa_a_portafoglio" ? 1 : -1) * num(p.amount) : 0;
}
async function cashDb(): Promise<CashLocal> {
  const c = ((await storage.getItem(CASH, null as never)) as CashLocal | null) ?? { base: { portafoglio: 0, cassa: 0 }, since: null, moves: [], reminders: [], srvMoves: [], srvReminders: [], srvOwed: 0 };
  if (!c.seeded) {
    const s = await cache<Rec | null>("/api/cash", null); // ultima copia nota: da lì ripartono i saldi
    if (s) cashServer(c, s);
    c.seeded = true;
    await cashSave(c);
  }
  return c;
}
const cashSign = (m: Rec) => (m.kind === "incasso" || m.kind === "giroconto_in" ? 1 : -1) * num(m.amount);
const cashActive = (c: CashLocal) => c.moves.filter((m) => !c.since || String(m.created_at) >= c.since);
const cashOwed = (c: CashLocal) =>
  r2(cashActive(c).reduce((a, m) => (m.kind !== "spesa" || m.reconciled ? a : m.account === "portafoglio" && m.purpose === "officina" ? a + num(m.amount) : m.account === "cassa" && m.purpose === "personale" ? a - num(m.amount) : a), c.srvOwed));
function cashOverview(c: CashLocal) {
  const bal: Record<string, number> = { ...c.base };
  for (const m of cashActive(c)) bal[String(m.account)] = (bal[String(m.account)] ?? 0) + cashSign(m);
  const o = cashOwed(c);
  const fmt = Math.abs(o).toFixed(2).replace(".", ",");
  const td = today();
  const moves = [...c.moves, ...c.srvMoves].sort((a, b) => String(b.date).localeCompare(String(a.date)) || String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")));
  const todays = moves.filter((m) => m.date === td);
  const sum = (k: string) => r2(todays.filter((m) => m.kind === k).reduce((a, m) => a + num(m.amount), 0));
  return {
    portafoglio: r2(bal.portafoglio), cassa: r2(bal.cassa),
    proposal: Math.abs(o) >= 0.01 ? { amount: Math.abs(o), direction: o > 0 ? "cassa_a_portafoglio" : "portafoglio_a_cassa", text: o > 0 ? `Prendi ${fmt} € dalla cassa officina e rimettili nel portafogli` : `Rimetti ${fmt} € dal portafogli nella cassa officina` } : null,
    today: { spese: sum("spesa"), incassi: sum("incasso") },
    moves: moves.slice(0, 300),
    reminders: [...c.srvReminders, ...c.reminders].sort((a, b) => String(a.due_date ?? "9").localeCompare(String(b.due_date ?? "9"))).map((r) => ({ ...r, due: !!r.due_date && String(r.due_date) <= td })),
  };
}
function cashRebalance(c: CashLocal) {
  const o = cashOwed(c);
  if (Math.abs(o) < 0.01) return false;
  const [src, dst] = o > 0 ? ["cassa", "portafoglio"] : ["portafoglio", "cassa"];
  const t = new Date().toISOString();
  for (const m of cashActive(c)) if (m.kind === "spesa") m.reconciled = true;
  const g = { amount: Math.abs(o), purpose: "officina", description: "Ribilanciamento serale", date: today(), reconciled: true, created_at: t };
  c.moves.push({ ...g, id: rid("cl"), kind: "giroconto_out", account: src }, { ...g, id: rid("cl"), kind: "giroconto_in", account: dst });
  c.srvOwed = 0;
  return true;
}
// il server ha risposto: i suoi dati + i movimenti segnati sul telefono
export async function cashAfterServer(path: string, v: unknown) {
  const c = await cashDb();
  if (path.endsWith("/opening")) c.since = new Date().toISOString();
  const s = v as Rec | null;
  if (s && typeof s === "object" && "portafoglio" in s) cashServer(c, s);
  if (path.endsWith("/rebalance")) cashRebalance(c);
  await cashSave(c);
  return s && typeof s === "object" && "portafoglio" in s ? cashOverview(c) : v;
}
async function cashLocal(method: string, path: string, b: Rec | null) {
  const c = await cashDb();
  const seg = path.split("/"); // ["", "api", "cash", "moves", id]
  let out: unknown;
  if (method === "POST" && seg[3] === "moves") {
    const amount = r2(num(b?.amount));
    if (!(amount > 0)) throw new OfflineError("Importo non valido");
    const m = { id: rid("cl"), kind: b?.kind === "incasso" ? "incasso" : "spesa", amount, account: b?.account === "cassa" ? "cassa" : "portafoglio", purpose: b?.purpose === "personale" ? "personale" : "officina", description: String(b?.description ?? "").trim(), date: /^\d{4}-\d{2}-\d{2}$/.test(String(b?.date ?? "")) ? String(b?.date) : today(), reconciled: false, created_at: new Date().toISOString() };
    c.moves.push(m);
    out = m;
  } else if (method === "DELETE" && seg[3] === "moves") {
    const old = c.srvMoves.find((m) => String(m.id) === seg[4]);
    if (old) c.base[String(old.account) as "cassa"] = r2(c.base[String(old.account) as "cassa"] - cashSign(old)); // movimento già nei saldi di partenza: lo storno
    c.moves = c.moves.filter((m) => String(m.id) !== seg[4]);
    c.srvMoves = c.srvMoves.filter((m) => String(m.id) !== seg[4]);
    out = null;
  } else if (method === "POST" && seg[3] === "rebalance") {
    if (!cashRebalance(c)) throw new OfflineError("Niente da ribilanciare");
  } else if (method === "POST" && seg[3] === "opening") {
    c.base = { portafoglio: r2(num(b?.portafoglio)), cassa: r2(num(b?.cassa)) };
    c.since = new Date().toISOString();
    c.srvOwed = 0;
  } else if (method === "POST" && seg[3] === "reminders" && seg[5] === "done") {
    c.reminders = c.reminders.filter((r) => String(r.id) !== seg[4]);
    c.srvReminders = c.srvReminders.filter((r) => String(r.id) !== seg[4]);
    out = { ok: true };
  } else if (method === "POST" && seg[3] === "reminders") {
    if (!String(b?.text ?? "").trim()) throw new OfflineError("Scrivi il promemoria");
    const r = { id: rid("cr"), text: String(b?.text).trim(), due_date: b?.due_date ?? null, amount: b?.amount ?? null, done: false, created_at: new Date().toISOString() };
    c.reminders.push(r);
    out = r;
  }
  await cashSave(c);
  return out === undefined ? cashOverview(c) : out;
}

export async function handleOffline(method: string, path: string, body: Rec | null, user: User): Promise<unknown> {
  const q = new URLSearchParams(path.split("?")[1] ?? "");
  if (path.startsWith("/api/cash")) return cashLocal(method, path.split("?")[0], body);
  if (path.startsWith("/api/waste")) return wasteLocal(method, path.split("?")[0], body, user);
  if (path.startsWith("/api/stats/economics")) return economicsLocal(q);
  if (path.startsWith("/api/expenses/plan")) return planLocal(q);
  return calsLocal(method, path, q);
}
