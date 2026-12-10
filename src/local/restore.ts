// Ripristino da file di backup SENZA rete: i dati dell'officina vanno direttamente nella memoria del telefono
// (magazzino locale + copie salvate di clienti, lavori, mezzi, fatture, spese e dati officina).

import { storage } from "@/src/utils/storage";
import { replaceAll, setLocalEnabled, type Doc, type LPart } from "@/src/local/store";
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

const list = (dump: Record<string, unknown[]>, name: string) => ((dump[name] ?? []).map(plain) as Doc[]).filter((d) => !d.deleted_at);

async function cache(path: string, value: unknown) {
  await storage.setItem(`cache:${path}`, value as never);
  await rememberCache(path);
}

export async function restoreServerDumpLocally(dump: Record<string, unknown[]>): Promise<Record<string, number>> {
  const parts = list(dump, "parts").map((p) => ({
    alt_codes: [], category: "ricambi", quantity: 0, min_stock: 0, purchase_price: 0, sale_price: 0, supplier: "", location: "", code: "", vehicle_id: null, ...p,
  })) as unknown as LPart[];
  const vehicles = list(dump, "vehicles");
  await replaceAll({
    parts,
    moves: (dump.stock_moves ?? []).map(plain).slice(0, 5000) as Doc[],
    load_items: (dump.load_items ?? []).map(plain) as Doc[],
    prices: (dump.price_history ?? []).map(plain) as Doc[],
    vans: vehicles.map((v) => ({ id: v.id, name: String(v.name ?? "Furgone"), plate: String(v.plate ?? "") })),
  });
  await setLocalEnabled(true);

  const customers = list(dump, "customers");
  const names = new Map(customers.map((c) => [c.id, String(c.name ?? "")]));
  const jobs = list(dump, "jobs").map((j) => ({ customer_name: names.get(String(j.customer_id)) ?? "", parts: [], ...j }));
  await cache("/api/customers", customers);
  await cache("/api/vehicles", vehicles);
  await cache("/api/jobs", jobs);
  await cache("/api/invoices", list(dump, "invoices"));
  const expenses = list(dump, "expenses");
  await cache("/api/expenses", { items: expenses, total: expenses.reduce((a, e) => a + Number(e.amount ?? 0), 0), paid_total: 0 });
  const settings = list(dump, "settings")[0];
  if (settings) await cache("/api/settings", settings);
  await restoreExtra(list(dump, "suppliers"), list(dump, "vehicle_costs")); // fornitori e gasolio sul telefono
  for (const j of jobs) await cache(`/api/jobs/${j.id}`, j);
  for (const c of customers) await cache(`/api/customers/${c.id}`, c);
  return { ricambi: parts.length, clienti: customers.length, lavori: jobs.length, mezzi: vehicles.length };
}
