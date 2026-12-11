// Ripristino da file di backup SENZA rete: i dati dell'officina vanno direttamente nella memoria del telefono
// (magazzino locale + copie salvate di clienti, lavori, mezzi, fatture, spese e dati officina).

import { storage } from "@/src/utils/storage";
import { db, replaceAll, setLocalEnabled, type Doc, type LPart } from "@/src/local/store";
import { rememberCache } from "@/src/local/outbox";
import { restoreExtra } from "@/src/local/extra";

type Raw = Record<string, unknown>;

// formato del backup del server (bson): {"$oid": ".."}, {"$date": ..} -> testo semplice
function plain(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(plain);
  if (v && typeof v === "object") {
    const o = v as Raw;
    if (typeof o.$oid === "string") return o.$oid;
    if ("$date" in o) {
      const d = o.$date as unknown;
      const n = typeof d === "object" && d ? Number((d as Raw).$numberLong) : d;
      return new Date(n as string | number).toISOString();
    }
    if ("$numberLong" in o) return Number(o.$numberLong);
    if ("$numberDouble" in o) return Number(o.$numberDouble);
    const out: Raw = {};
    for (const [k, x] of Object.entries(o)) out[k === "_id" ? "id" : k] = plain(x);
    return out;
  }
  return v;
}

export const dumpList = (dump: Record<string, unknown[]>, name: string) => ((dump[name] ?? []).map(plain) as Doc[]).filter((d) => !d.deleted_at);

const normKey = (p: { name?: unknown; code?: unknown }) => `${String(p.code ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "")}|${String(p.code ?? "").trim() ? "" : String(p.name ?? "").toLowerCase().replace(/[^a-z0-9]/g, "")}`;

// data/ora dell'ultima modifica di un record (se c'è)
export const stamp = (x: unknown): number => {
  const o = (x ?? {}) as Raw;
  const t = Date.parse(String(o.updated_at ?? o.modified_at ?? o.created_at ?? o.date ?? ""));
  return isNaN(t) ? 0 : t;
};

// unione per ID: nuovo -> aggiunto; già presente -> vince la versione modificata più di recente (niente doppioni)
export function unionById<T extends { id?: unknown }>(old: T[], incoming: T[]): { list: T[]; added: number; updated: number; kept: number } {
  const map = new Map(old.map((x) => [String(x.id), x]));
  let added = 0;
  let updated = 0;
  let kept = 0;
  for (const x of incoming) {
    const cur = map.get(String(x.id));
    if (!cur) {
      added++;
      map.set(String(x.id), { ...x, _merged: true });
    } else if (stamp(x) > stamp(cur)) {
      updated++;
      map.set(String(x.id), { ...cur, ...x, _merged: true });
    } else kept++; // sul telefono c'è una versione più recente (o uguale): la tengo
  }
  return { list: [...map.values()], added, updated, kept };
}

async function cache(path: string, value: unknown) {
  await storage.setItem(`cache:${path}`, value as never);
  await rememberCache(path);
}

export async function restoreServerDumpLocally(dump: Record<string, unknown[]>, merge = false): Promise<Record<string, number>> {
  const parts = dumpList(dump, "parts").map((p) => ({
    alt_codes: [], category: "ricambi", quantity: 0, min_stock: 0, purchase_price: 0, sale_price: 0, supplier: "", location: "", code: "", vehicle_id: null, ...p,
  })) as unknown as LPart[];
  let vehicles = dumpList(dump, "vehicles");
  const incoming = {
    parts,
    moves: (dump.stock_moves ?? []).map(plain).slice(0, 5000) as Doc[],
    load_items: (dump.load_items ?? []).map(plain) as Doc[],
    prices: (dump.price_history ?? []).map(plain) as Doc[],
    vans: vehicles.map((v) => ({ id: v.id, name: String(v.name ?? "Furgone"), plate: String(v.plate ?? "") })),
  };
  let partsAdded = parts.length;
  let partsKept = 0;
  if (merge) {
    const cur = await db();
    // stesso articolo con id diverso (stesso codice, o stesso nome se senza codice, nello stesso magazzino): aggiorno quello esistente
    const byKey = new Map(cur.parts.filter((p) => !p.deleted_at).map((p) => [`${p.vehicle_id ?? ""}#${normKey(p)}`, p.id]));
    const mapped = parts.map((p) => {
      const same = byKey.get(`${p.vehicle_id ?? ""}#${normKey(p)}`);
      return same && !cur.parts.some((x) => x.id === p.id) ? { ...p, id: same } : p;
    });
    const u = unionById(cur.parts, mapped);
    partsAdded = u.added;
    partsKept = u.kept;
    await replaceAll({
      parts: u.list,
      moves: unionById(cur.moves, incoming.moves).list.slice(-5000),
      load_items: unionById(cur.load_items, incoming.load_items).list,
      prices: unionById(cur.prices, incoming.prices).list,
      vans: unionById(cur.vans, incoming.vans).list,
    });
  } else await replaceAll(incoming);
  await setLocalEnabled(true);

  const old = async <T,>(path: string) => (merge ? (((await storage.getItem(`cache:${path}`, null as never)) as T[] | null) ?? []) : []);
  const custU = unionById(await old<Doc>("/api/customers"), dumpList(dump, "customers"));
  const customers = custU.list;
  const names = new Map(customers.map((c) => [c.id, String(c.name ?? "")]));
  const jobsU = unionById(await old<Doc>("/api/jobs"), dumpList(dump, "jobs").map((j) => ({ customer_name: names.get(String(j.customer_id)) ?? "", parts: [], ...j })));
  const jobs = jobsU.list;
  vehicles = unionById(await old<Doc>("/api/vehicles"), vehicles).list;
  await cache("/api/customers", customers);
  await cache("/api/vehicles", vehicles);
  await cache("/api/jobs", jobs);
  const invoices = unionById(await old<Doc>("/api/invoices"), dumpList(dump, "invoices")).list;
  await cache("/api/invoices", invoices);
  const oldExp = merge ? (((await storage.getItem("cache:/api/expenses", null as never)) as { items?: Doc[] } | null)?.items ?? []) : [];
  const expenses = unionById(oldExp, dumpList(dump, "expenses")).list;
  await cache("/api/expenses", { items: expenses, total: expenses.reduce((a, e) => a + Number(e.amount ?? 0), 0), paid_total: 0 });
  const settings = dumpList(dump, "settings")[0];
  if (settings) await cache("/api/settings", settings);
  await restoreExtra(dumpList(dump, "suppliers"), dumpList(dump, "vehicle_costs"), merge); // fornitori e gasolio sul telefono
  for (const j of jobs) await cache(`/api/jobs/${j.id}`, j);
  for (const c of customers) await cache(`/api/customers/${c.id}`, c);
  for (const i of invoices) await cache(`/api/invoices/${i.id}`, i);
  for (const x of expenses) await cache(`/api/expenses/${x.id}`, x);
  return { ricambi: parts.length, nuovi_ricambi: partsAdded, clienti: customers.length, lavori: jobs.length, nuovi_lavori: jobsU.added, mezzi: vehicles.length, piu_recenti_tenuti: jobsU.kept + partsKept + custU.kept };
}

// file di backup costruito dai dati del TELEFONO (stesso formato del server): funziona senza rete
export async function localDump(): Promise<Record<string, unknown[]>> {
  // se il server risponde, prima aggiorno le copie del telefono (così il file è completo); senza rete uso quelle che ci sono
  const { api } = await import("@/src/lib/api");
  await Promise.all(["/api/customers", "/api/jobs", "/api/invoices", "/api/expenses", "/api/vehicles", "/api/suppliers", "/api/settings"].map((p) => api.get(p).catch(() => null)));
  const d0 = await db();
  await Promise.all(d0.vans.map((v) => api.get(`/api/vehicles/${v.id}/costs`).catch(() => null)));
  const d = await db();
  const get = async (path: string) => ((await storage.getItem(`cache:${path}`, null as never)) as unknown) ?? null;
  const asList = (v: unknown) => (Array.isArray(v) ? v : ((v as { items?: unknown[] } | null)?.items ?? []));
  const withId = (xs: unknown[]) => (xs as Raw[]).map(({ id, ...x }) => ({ _id: id, ...x }));
  const cachedVehicles = asList(await get("/api/vehicles")) as Raw[];
  const vehicles = [...cachedVehicles, ...d.vans.filter((v) => !cachedVehicles.some((c) => c.id === v.id))];
  const { exportExtra } = await import("@/src/local/extra");
  const extra = await exportExtra();
  const settings = await get("/api/settings");
  return {
    users: [{ _id: "titolare", role: "admin", name: "Titolare" }],
    parts: withId(d.parts), stock_moves: withId(d.moves), load_items: withId(d.load_items), price_history: withId(d.prices),
    vehicles: withId(vehicles), customers: withId(asList(await get("/api/customers"))), jobs: withId(asList(await get("/api/jobs"))),
    invoices: withId(asList(await get("/api/invoices"))), expenses: withId(asList(await get("/api/expenses"))),
    settings: settings ? withId([settings]) : [], suppliers: extra.suppliers.map((s) => ({ _id: s.key, ...s })), vehicle_costs: withId(extra.costs),
  };
}
