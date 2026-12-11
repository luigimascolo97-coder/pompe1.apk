// Fornitori e rifornimenti (gasolio) salvati sul telefono: funzionano senza server.
// La prima volta, se il server risponde, ne copio i dati; poi tutto resta locale.

import { storage } from "@/src/utils/storage";
import type { LPart } from "@/src/local/store";

const SUP = "local_suppliers_v1";
const COSTS = "local_vehicle_costs_v1";
const SEEDED = "local_extra_seeded_v1";

export interface LSupplier {
  key: string;
  name: string;
  phone: string;
  email: string;
  contact: string;
  notes: string;
  expense_category: string;
  primary: boolean;
}
export interface LCost {
  id: string;
  vehicle_id: string;
  kind: string;
  amount: number;
  date: string;
  km: number | null;
  liters: number | null;
  price_per_liter: number | null;
  notes: string;
}

class LocalError extends Error {
  status = 400;
}

const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const getSup = async () => ((await storage.getItem(SUP, null as never)) as LSupplier[] | null) ?? [];
const getCosts = async () => ((await storage.getItem(COSTS, null as never)) as LCost[] | null) ?? [];
const seeded = async () => ((await storage.getItem(SEEDED, null as never)) as string[] | null) ?? [];
async function markSeeded(k: string) {
  await storage.setItem(SEEDED, [...new Set([...(await seeded()), k])] as never);
}

// prima apertura: copia dal server se raggiungibile (una volta per elenco)
async function seed<T>(key: string, path: string): Promise<T | null> {
  if ((await seeded()).includes(key)) return null;
  try {
    const { serverRequest } = await import("@/src/lib/api");
    const v = await serverRequest<T>(path);
    await markSeeded(key);
    return v;
  } catch {
    return null;
  }
}

const COST_LABELS: Record<string, string> = { carburante: "Carburante", tagliando: "Tagliando", riparazione: "Riparazioni", gomme: "Gomme", pedaggi: "Pedaggi e parcheggi", altro: "Altro" };

// storico rifornimenti/costi del server (tutti gli anni), unito per id una sola volta per mezzo
async function seedCosts(vid: string) {
  const done = await seeded();
  if (done.includes("costs-all") || done.includes(`costs-${vid}`)) return;
  try {
    const { serverRequest } = await import("@/src/lib/api");
    const first = await serverRequest<{ items: Record<string, unknown>[]; years?: number[] }>(`/api/vehicles/${vid}/costs`);
    const all = [...first.items];
    for (const y of first.years ?? []) {
      if (y === new Date().getFullYear()) continue;
      all.push(...(await serverRequest<{ items: Record<string, unknown>[] }>(`/api/vehicles/${vid}/costs?year=${y}`)).items);
    }
    const srv: LCost[] = [];
    for (const r of all.filter((x) => x.source !== "rinnovo")) {
      try {
        srv.push(cleanCost(r, vid, String(r.id)));
      } catch {
        // voce incompleta: la salto
      }
    }
    const list = await getCosts();
    await storage.setItem(COSTS, [...list.filter((c) => !srv.some((x) => x.id === c.id)), ...srv] as never);
    await markSeeded(`costs-${vid}`);
  } catch {
    // senza server: riprovo la prossima volta
  }
}

export async function exportExtra() {
  return { suppliers: await getSup(), costs: await getCosts() };
}

export async function ensureLocalSupplier(name: string) {
  const list = await getSup();
  if (list.some((s) => s.key === name.toLowerCase())) return;
  await storage.setItem(SUP, [...list, { key: name.toLowerCase(), name, phone: "", email: "", contact: "", notes: "", expense_category: "", primary: false }] as never);
}

// usato dal ripristino da file (backup del server)
export async function restoreExtra(suppliers: Record<string, unknown>[], costs: Record<string, unknown>[], merge = false) {
  const oldSup = merge ? await getSup() : [];
  const oldCosts = merge ? await getCosts() : [];
  const newSup: LSupplier[] = suppliers.map((s) => ({ key: String(s.id ?? s.key ?? s.name ?? "").toLowerCase(), name: String(s.name ?? s.id ?? ""), phone: String(s.phone ?? ""), email: String(s.email ?? ""), contact: String(s.contact ?? ""), notes: String(s.notes ?? ""), expense_category: String(s.expense_category ?? ""), primary: !!s.primary }));
  await storage.setItem(SUP, [...oldSup.filter((o) => !newSup.some((n) => n.key === o.key)), ...newSup] as never);
  const newCosts: LCost[] = costs.map((c) => ({ id: String(c.id), vehicle_id: String(c.vehicle_id ?? ""), kind: String(c.kind ?? "carburante"), amount: Number(c.amount ?? 0), date: String(c.date ?? "").slice(0, 10), km: (c.km as number) ?? null, liters: (c.liters as number) ?? null, price_per_liter: (c.price_per_liter as number) ?? null, notes: String(c.notes ?? "") }));
  await storage.setItem(COSTS, [...oldCosts.filter((o) => !newCosts.some((n) => n.id === o.id)), ...newCosts] as never);
  // segno come "già caricati" solo gli elenchi presenti nel file, senza perdere i segni esistenti
  if (suppliers.length) await markSeeded("suppliers");
  if (costs.length) await markSeeded("costs-all");
}

function supOut(s: LSupplier, parts: LPart[]) {
  const mine = parts.filter((p) => !p.deleted_at && !p.vehicle_id && (p.supplier ?? "").trim().toLowerCase() === s.key);
  return { ...s, saved: true, parts_count: mine.length, low_count: mine.filter((p) => p.min_stock > 0 && p.quantity <= p.min_stock).length };
}

function cleanSup(b: Record<string, unknown>): LSupplier {
  const name = String(b.name ?? "").trim();
  if (!name) throw new LocalError("Inserisci il nome del fornitore");
  const email = String(b.email ?? "").trim();
  if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new LocalError("Email non valida");
  return { key: name.toLowerCase(), name, phone: String(b.phone ?? "").trim(), email, contact: String(b.contact ?? "").trim(), notes: String(b.notes ?? "").trim(), expense_category: String(b.expense_category ?? ""), primary: !!b.primary };
}

function cleanCost(b: Record<string, unknown>, vehicle_id: string, id: string): LCost {
  const amount = Number(b.amount);
  if (!(amount > 0)) throw new LocalError("Inserisci l'importo");
  const date = String(b.date ?? "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new LocalError("Data non valida (AAAA-MM-GG)");
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Number(v));
  return { id, vehicle_id, kind: String(b.kind ?? "carburante"), amount: Math.round(amount * 100) / 100, date, km: n(b.km), liters: n(b.liters), price_per_liter: n(b.price_per_liter), notes: String(b.notes ?? "").trim() };
}

// undefined = non è di questo modulo
export async function handleExtra(method: string, seg: string[], q: URLSearchParams, body: Record<string, unknown> | null, parts: LPart[], vans: { id: string; name: string; plate?: string }[]): Promise<unknown> {
  if (seg[0] === "suppliers" && seg.length <= 2) {
    let list = await getSup();
    {
      // prima volta con server: unisco i suoi fornitori a quelli già sul telefono (anche se creati da una scansione)
      const srv = await seed<Record<string, unknown>[]>("suppliers", "/api/suppliers");
      if (srv?.length) {
        const fromSrv: LSupplier[] = [];
        for (const x of srv.filter((y) => y.saved !== false)) {
          try {
            fromSrv.push(cleanSup(x));
          } catch {
            // voce senza nome: la salto
          }
        }
        list = [...fromSrv.filter((a) => !list.some((b) => b.key === a.key)), ...list];
        await storage.setItem(SUP, list as never);
      }
    }
    const key = seg[1] ? decodeURIComponent(seg[1]) : null;
    if (method === "GET" && !key) {
      // anche i fornitori scritti nei ricambi ma non ancora in elenco
      const names = new Map<string, string>();
      for (const p of parts) if (!p.deleted_at && !p.vehicle_id && p.supplier?.trim()) names.set(p.supplier.trim().toLowerCase(), p.supplier.trim());
      const all = [...list.map((s) => supOut(s, parts))];
      for (const [k, name] of names) if (!list.some((s) => s.key === k)) all.push({ ...supOut({ key: k, name, phone: "", email: "", contact: "", notes: "", expense_category: "", primary: false }, parts), saved: false });
      return all.sort((a, b) => Number(!a.primary) - Number(!b.primary) || a.name.localeCompare(b.name));
    }
    if (method === "POST" && !key) {
      const s = cleanSup(body ?? {});
      if (list.some((x) => x.key === s.key)) throw new LocalError("Fornitore già presente");
      if (s.primary) list = list.map((x) => ({ ...x, primary: false }));
      await storage.setItem(SUP, [...list, s] as never);
      return supOut(s, parts);
    }
    if (method === "PUT" && key) {
      const s = cleanSup(body ?? {});
      if (s.primary) list = list.map((x) => ({ ...x, primary: false }));
      await storage.setItem(SUP, [...list.filter((x) => x.key !== key && x.key !== s.key), s] as never);
      return supOut(s, parts);
    }
    if (method === "DELETE" && key) {
      await storage.setItem(SUP, list.filter((x) => x.key !== key) as never);
      return null;
    }
  }

  // riepilogo costi flotta: tutti i mezzi con i rifornimenti/costi salvati sul telefono
  if (seg[0] === "vehicles" && seg[1] === "costs" && !seg[2] && method === "GET") {
    const year = Number(q.get("year") ?? new Date().getFullYear());
    const cachedV = ((await storage.getItem("cache:/api/vehicles", null as never)) as { id: string; name: string; plate?: string }[] | null) ?? [];
    const all = [...vans, ...cachedV.filter((v) => !vans.some((x) => x.id === v.id))];
    const out: Record<string, unknown>[] = [];
    const years = new Set<number>([year]);
    for (const v of all) {
      const sum = (await handleExtra("GET", ["vehicles", v.id, "costs"], new URLSearchParams({ year: String(year) }), null, parts, all)) as { total: number; years: number[] };
      sum.years.forEach((y) => years.add(y));
      out.push(sum);
    }
    out.sort((a, b) => Number(b.total) - Number(a.total));
    return { year, vehicles: out, total: Math.round(out.reduce((a, x) => a + Number(x.total), 0) * 100) / 100, years: [...years].sort((a, b) => b - a) };
  }

  if (seg[0] === "vehicles" && seg[1] && seg[1] !== "costs" && seg[2] === "costs") {
    const vid = seg[1];
    await seedCosts(vid); // prima di tutto (anche prima di un salvataggio): unisco lo storico del server
    let list = await getCosts();
    const year = Number(q.get("year") ?? new Date().getFullYear());
    if (method === "GET") {
      const mine = list.filter((c) => c.vehicle_id === vid);
      const rows = mine
        .filter((c) => c.date.startsWith(String(year)))
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((c) => ({ ...c, source: "costo", label: COST_LABELS[c.kind] ?? c.kind }));
      const byKind = new Map<string, { kind: string; label: string; total: number; count: number }>();
      for (const r of rows) {
        const k = byKind.get(r.kind) ?? { kind: r.kind, label: r.label, total: 0, count: 0 };
        k.total = Math.round((k.total + r.amount) * 100) / 100;
        k.count++;
        byKind.set(r.kind, k);
      }
      const total = Math.round(rows.reduce((a, c) => a + c.amount, 0) * 100) / 100;
      const kms = rows.map((r) => r.km).filter((k): k is number => !!k);
      const km_driven = kms.length >= 2 ? Math.round(Math.max(...kms) - Math.min(...kms)) : null;
      const v = vans.find((x) => x.id === vid);
      return {
        vehicle_id: vid, name: v?.name ?? "Furgone", plate: v?.plate ?? "", year, total, items: rows,
        by_kind: [...byKind.values()].sort((a, b) => b.total - a.total),
        fuel_total: Math.round(rows.filter((r) => r.kind === "carburante").reduce((a, r) => a + r.amount, 0) * 100) / 100,
        liters: Math.round(rows.reduce((a, r) => a + (r.liters ?? 0), 0) * 100) / 100,
        km_driven, cost_per_km: km_driven ? Math.round((total / km_driven) * 1000) / 1000 : null,
        years: [...new Set([year, ...mine.map((c) => Number(c.date.slice(0, 4)))])].sort((a, b) => b - a),
      };
    }
    if (method === "POST" && !seg[3]) {
      const c = cleanCost(body ?? {}, vid, rid());
      await storage.setItem(COSTS, [c, ...list] as never);
      return { id: c.id };
    }
    if (method === "PATCH" && seg[3]) {
      if (!list.some((c) => c.id === seg[3])) throw Object.assign(new LocalError("Costo non trovato"), { status: 404 });
      const c = cleanCost(body ?? {}, vid, seg[3]);
      list = list.map((x) => (x.id === seg[3] ? c : x));
      await storage.setItem(COSTS, list as never);
      return { id: c.id };
    }
    if (method === "DELETE" && seg[3]) {
      await storage.setItem(COSTS, list.filter((x) => x.id !== seg[3]) as never);
      return null;
    }
  }
  return undefined;
}
