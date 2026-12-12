// Endpoint del magazzino eseguiti sul telefono: stesse risposte del server, così le schermate non cambiano.

import { fleetDetails } from "@/src/local/fleet";
import { db, newId, nowIso, save, type Doc, type LPart } from "@/src/local/store";
import { ensureLocalSupplier, handleExtra } from "@/src/local/extra";

export class LocalError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

type User = { name?: string; email?: string } | null;
const norm = (c: string) => (c || "").replace(/[\s.\-/]/g, "").toUpperCase();
const r2 = (n: number) => Math.round(n * 100) / 100;
const normName = (s: string) => (s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
const codesOf = (p: Pick<LPart, "code" | "alt_codes">) => new Set([p.code, ...(p.alt_codes ?? []).map((a) => a.code)].map(norm).filter(Boolean));

// stesso prodotto in un magazzino (null = officina): codice uguale (anche alternativo) o, senza codice, stesso nome
function findTwin(parts: LPart[], part: Pick<LPart, "name" | "code" | "alt_codes">, wh: string | null): LPart | undefined {
  const mine = codesOf(part);
  const main = norm(part.code);
  let byCode: LPart | undefined;
  let byName: LPart | undefined;
  for (const p of parts) {
    if (p.deleted_at || (p.vehicle_id || null) !== wh) continue;
    if (main && norm(p.code) === main) return p;
    const codes = codesOf(p);
    if ([...mine].some((c) => codes.has(c))) byCode ??= p;
    else if (normName(p.name) && normName(p.name) === normName(part.name) && !(mine.size && codes.size)) byName ??= p;
  }
  return byCode ?? byName;
}

// stesso prodotto nel magazzino officina (per Diesel AI: confronto prezzi da fattura)
export async function officinaMatch(name: string, code: string): Promise<LPart | undefined> {
  return findTwin((await db()).parts, { name, code, alt_codes: [] }, null);
}


function ensureWorkshopCard(parts: LPart[], van: LPart): LPart {
  let t = findTwin(parts, van, null);
  if (!t) {
    t = { ...van, id: newId(), quantity: 0, min_stock: 0, location: "", vehicle_id: null, created_at: nowIso() };
    parts.push(t);
  }
  return t;
}

// pezzi saliti sul furgone: scheda anche in officina e scarico da lì (mai sotto zero)
async function drawFromWorkshop(van: LPart, qty: number, user: User): Promise<string> {
  const d = await db();
  const existed = !!findTwin(d.parts, van, null);
  const t = ensureWorkshopCard(d.parts, van);
  const take = r2(Math.min(qty, Math.max(0, t.quantity)));
  if (take > 0) {
    t.quantity = r2(t.quantity - take);
    await logMove(t, "trasferimento", take, user, { to: van.vehicle_id, dest: van.id, note: "Caricato sul furgone" });
  }
  const short = r2(qty - take);
  if (short <= 0) return "";
  if (!existed) return "Scheda creata anche in Officina (giacenza officina 0, niente da scaricare)";
  if (take <= 0) return "In Officina non ce n'erano: giacenza officina invariata";
  return `In Officina ne mancavano ${short}: scaricati solo ${take}`;
}

async function applyScanLocal(d: Awaited<ReturnType<typeof db>>, b: Record<string, unknown>, user: User) {
  const supplier = String(b.supplier ?? b.scanned_supplier ?? "").trim();
  const doc = [b.doc_number, b.doc_date].filter(Boolean).join(" del ");
  let updated = 0;
  let created = 0;
  const loaded: { id: string; name: string; quantity: number }[] = []; // per "→ Furgone" subito dopo il carico
  for (const r of (b.rows as Record<string, unknown>[]) ?? []) {
    const qty = r2(Number(r.quantity) || 0);
    const name = String(r.name ?? "").trim();
    if (!name || qty <= 0) continue;
    const net = Number(r.net_price) || 0;
    const byId = r.part_id ? d.parts.find((p) => p.id === r.part_id && !p.deleted_at && !p.vehicle_id) : undefined;
    const twin = byId ?? findTwin(d.parts, { name, code: String(r.code ?? ""), alt_codes: [] }, null);
    if (twin) {
      twin.quantity = r2(twin.quantity + qty);
      if (net > 0) twin.purchase_price = net;
      if (supplier && !twin.supplier) twin.supplier = supplier;
      await logMove(twin, "carico", qty, user, { note: doc ? `Documento ${doc}` : "Da scansione" });
      updated++;
      loaded.push({ id: twin.id, name: twin.name, quantity: qty });
    } else {
      const part = {
        id: newId(), name, code: String(r.code ?? "").trim(), alt_codes: [], category: String(r.category ?? "ricambi"), quantity: qty, min_stock: 0,
        purchase_price: net, sale_price: Number(r.sale_price) || 0, supplier, location: "", vehicle_id: null, created_at: nowIso(),
      } as unknown as LPart;
      d.parts.push(part);
      await logMove(part, "nuovo", qty, user, { note: doc ? `Documento ${doc}` : "Da scansione" });
      created++;
      loaded.push({ id: part.id, name, quantity: qty });
    }
  }
  await save();
  if (supplier) await ensureLocalSupplier(supplier); // fornitore creato/aggiornato sul telefono
  return { updated, created, price_suggestions: [], loaded };
}

export async function syncWorkshopCardsLocal(): Promise<number> {
  const d = await db();
  const before = d.parts.length;
  for (const p of d.parts.filter((x) => !x.deleted_at && x.vehicle_id)) ensureWorkshopCard(d.parts, p);
  const created = d.parts.length - before;
  if (created) await save();
  return created;
}

async function whName(vid: string | null | undefined): Promise<string> {
  if (!vid) return "Officina";
  return (await db()).vans.find((v) => v.id === vid)?.name || "Furgone";
}

async function getPart(id: string): Promise<LPart> {
  const p = (await db()).parts.find((x) => x.id === id && !x.deleted_at);
  if (!p) throw new LocalError("Ricambio non trovato", 404);
  return p;
}

async function logMove(p: LPart, kind: string, qty: number, user: User, extra: { to?: string | null; dest?: string; note?: string; job?: Doc } = {}) {
  const from = p.vehicle_id || null;
  (p as unknown as Record<string, unknown>).updated_at = nowIso(); // ogni movimento di quantità aggiorna la data di modifica del ricambio
  const m: Doc = {
    id: newId(), part_id: p.id, part_name: p.name, code: p.code, kind, quantity: r2(qty), from_name: await whName(from),
    part_ids: [p.id, ...(extra.dest ? [extra.dest] : [])], from_wh: from || "officina", warehouses: [from || "officina"],
    user_name: user?.name || user?.email || "", note: extra.note ?? "", created_at: nowIso(), unit_price: r2(p.sale_price || 0),
  };
  if (extra.to !== undefined) {
    m.to_name = await whName(extra.to);
    m.to_wh = extra.to || "officina";
    (m.warehouses as string[]).push(extra.to || "officina");
  }
  if (extra.job) {
    m.job_id = extra.job.id;
    m.job_label = [extra.job.customer_name, extra.job.vehicle].filter(Boolean).join(" · ");
  }
  (await db()).moves.unshift(m);
}

function matches(p: LPart, search: string): boolean {
  const s = search.toLowerCase().trim();
  if (!s) return true;
  const hay = [p.name, p.code, p.supplier, ...(p.alt_codes ?? []).map((a) => a.code)].join(" ").toLowerCase();
  if (s.split(/\s+/).every((w) => hay.includes(w))) return true;
  const c = norm(s);
  return c.length >= 3 && [p.code, ...(p.alt_codes ?? []).map((a) => a.code)].some((x) => norm(x).includes(c));
}

// copia inventario tra furgoni: anagrafica e soglie (e, se scelto, le quantità) senza doppioni; con anteprima
export async function copyInventoryLocal(fromVan: string, toVan: string, withQty: boolean, apply: boolean, user: User) {
  const d = await db();
  let created = 0;
  let updated = 0;
  let pcs = 0;
  for (const p of d.parts.filter((x) => !x.deleted_at && x.vehicle_id === fromVan)) {
    const twin = findTwin(d.parts, p, toVan);
    const q = withQty ? Math.max(0, p.quantity) : 0;
    if (twin) {
      if (!apply) {
        updated++;
        continue;
      }
      if (!twin.min_stock && p.min_stock) twin.min_stock = p.min_stock;
      if (withQty && q > twin.quantity) {
        const diff = r2(q - twin.quantity);
        twin.quantity = q;
        pcs += diff;
        await logMove(twin, "copia_inventario", diff, user, { note: `Copia inventario da ${await whName(fromVan)}` });
      }
      updated++;
    } else {
      created++;
      pcs += q;
      if (!apply) continue;
      const c: LPart = { ...p, id: newId(), quantity: q, vehicle_id: toVan, location: "", created_at: nowIso() };
      d.parts.push(c);
      await logMove(c, "copia_inventario", q, user, { note: `Copia inventario da ${await whName(fromVan)}` });
    }
  }
  if (apply) await save();
  return { created, updated, pcs };
}

async function moveStock(src: LPart, dest: string | null, qty: number, user: User, note = ""): Promise<string> {
  if ((src.vehicle_id || null) === dest) throw new LocalError("Il ricambio è già in questo magazzino");
  qty = r2(qty);
  if (src.quantity < qty) throw new LocalError(`${src.name}: disponibili solo ${src.quantity} pz`);
  const d = await db();
  src.quantity = r2(src.quantity - qty);
  let target = findTwin(d.parts, src, dest);
  if (target) target.quantity = r2(target.quantity + qty);
  else {
    target = { ...src, id: newId(), quantity: qty, min_stock: 0, location: "", vehicle_id: dest, created_at: nowIso() };
    d.parts.push(target);
  }
  await logMove(src, "trasferimento", qty, user, { to: dest, dest: target.id, note });
  return target.id;
}

async function loadOut(it: Doc) {
  const p = (await db()).parts.find((x) => x.id === it.part_id && !x.deleted_at);
  return { ...it, loaded: !!it.loaded, jobs: it.jobs ?? [], workshop_available: p?.quantity ?? 0 };
}

const PART_FIELDS = ["name", "code", "alt_codes", "category", "quantity", "min_stock", "purchase_price", "purchase_price_vat", "sale_price", "supplier", "location"] as const;

function cleanAlt(list: unknown, main: string) {
  const out: { code: string; label: string }[] = [];
  for (const a of (list as { code?: string; label?: string }[]) ?? []) {
    const c = String(a?.code ?? "").trim().toUpperCase();
    if (c && norm(c) !== norm(main) && !out.some((x) => norm(x.code) === norm(c))) out.push({ code: c, label: String(a?.label ?? "").slice(0, 30) });
  }
  return out.slice(0, 15);
}

// furgoni salvati sul telefono (per aprire il magazzino senza server)
export async function localVans() {
  const d = await db();
  const det = await fleetDetails();
  return d.vans.map((v) => ({ kind: "furgone", km: null, renewals: [], ...(det.get(v.id) ?? {}), id: v.id, name: v.name, plate: v.plate ?? "" }));
}

// scorte basse per la Home, dal magazzino sul telefono (stessa regola e stessa forma del riepilogo del server)
export async function localLowStock() {
  const low = (await db()).parts.filter((p) => !p.deleted_at && p.quantity <= (p.min_stock || 0)).sort((a, b) => a.quantity - (a.min_stock || 0) - (b.quantity - (b.min_stock || 0)));
  return {
    scorte_basse_count: low.length,
    scorte_basse: low.slice(0, 5).map((p) => ({ id: p.id, name: p.name + (p.vehicle_id ? " (furgone)" : ""), code: p.code, category: p.category, quantity: p.quantity, min_stock: p.min_stock })),
  };
}

// restituisce undefined se l'endpoint non è del magazzino (va al server)
export async function handleLocal(method: string, path: string, body: Record<string, unknown> | null, user: User): Promise<unknown> {
  const [p, qs] = path.split("?");
  const q = new URLSearchParams(qs ?? "");
  const seg = p.replace(/^\/api\//, "").split("/");
  const d = await db();

  let extra: unknown;
  try {
    extra = await handleExtra(method, seg, q, body, d.parts, d.vans); // fornitori e gasolio sul telefono
  } catch (e) {
    throw new LocalError(e instanceof Error ? e.message : "Errore", (e as { status?: number }).status ?? 400);
  }
  if (extra !== undefined) return extra;
  if (seg[0] === "parts" && seg[1] === "sync-workshop" && method === "POST") return { created: await syncWorkshopCardsLocal() };
  // ricambi confermati da foto fattura / scansione: subito e solo nel magazzino dell'officina sul telefono
  if (seg[0] === "parts" && seg[1] === "scan" && seg[2] === "apply" && method === "POST") return applyScanLocal(d, body ?? {}, user);
  if (seg[0] === "parts" && !["scan", "identify", "pricelist"].includes(seg[1] ?? "")) {
    if (seg.length === 1 && method === "GET") {
      const wh = q.get("warehouse") || "officina";
      const cat = q.get("category") || "tutti";
      let list = d.parts.filter((x) => !x.deleted_at && (wh === "tutti" || (wh === "officina" ? !x.vehicle_id : x.vehicle_id === wh)));
      if (cat !== "tutti") list = list.filter((x) => x.category === cat);
      const s = q.get("search") || "";
      if (s) list = list.filter((x) => matches(x, s));
      if (q.get("low_stock") === "1") list = list.filter((x) => x.quantity <= x.min_stock);
      return [...list].sort((a, b) => a.name.localeCompare(b.name));
    }
    if (seg.length === 1 && method === "POST") {
      const b = body ?? {};
      if (!String(b.name ?? "").trim()) throw new LocalError("Il nome è obbligatorio");
      const part: LPart = {
        id: newId(), name: String(b.name).trim(), code: String(b.code ?? "").trim().toUpperCase(), alt_codes: [], category: String(b.category ?? "ricambi"),
        quantity: Number(b.quantity ?? 0), min_stock: Number(b.min_stock ?? 0), purchase_price: Number(b.purchase_price ?? 0),
        purchase_price_vat: (b.purchase_price_vat as number) ?? null, sale_price: Number(b.sale_price ?? 0), supplier: String(b.supplier ?? ""),
        location: String(b.location ?? ""), vehicle_id: (b.vehicle_id as string) || null, created_at: nowIso(),
      };
      part.alt_codes = cleanAlt(b.alt_codes, part.code);
      if (!part.vehicle_id) {
        // officina: prodotto già presente -> aggiorno la scheda, niente doppioni
        const twin = findTwin(d.parts, part, null);
        if (twin) {
          for (const f of ["code", "category", "purchase_price", "sale_price", "supplier", "location", "min_stock"] as const) {
            if (part[f] && !twin[f]) (twin as unknown as Record<string, unknown>)[f] = part[f];
          }
          if (part.alt_codes.length) twin.alt_codes = cleanAlt([...(twin.alt_codes ?? []), ...part.alt_codes], twin.code);
          if (part.quantity > 0) {
            twin.quantity = r2(twin.quantity + part.quantity);
            await logMove(twin, "carico", part.quantity, user, { note: "Prodotto già presente: scheda aggiornata" });
          }
          await save();
          return { ...twin, merged: true };
        }
      }
      d.parts.push(part);
      if (part.quantity > 0) await logMove(part, "nuovo", part.quantity, user);
      if (part.purchase_price && !part.vehicle_id) d.prices.unshift({ id: newId(), part_id: part.id, price: part.purchase_price, quantity: part.quantity || null, supplier: part.supplier, kind: "iniziale", user_name: user?.name ?? "", date: nowIso() });
      const warn = part.vehicle_id ? await drawFromWorkshop(part, part.quantity, user) : "";
      await save();
      return warn ? { ...part, workshop_note: warn } : part;
    }
    const part = await getPart(seg[1]);
    if (seg.length === 2) {
      if (method === "GET") return part;
      if (method === "DELETE") {
        part.deleted_at = nowIso();
        await logMove(part, "eliminato", -part.quantity, user);
        await save();
        return null;
      }
      if (method === "PATCH") {
        const b = body ?? {};
        const before = part.quantity;
        const oldPrice = part.purchase_price;
        for (const f of PART_FIELDS) if (f in b && b[f] !== undefined && b[f] !== null) (part as unknown as Record<string, unknown>)[f] = b[f];
        (part as unknown as Record<string, unknown>).updated_at = nowIso(); // per l'unione tra dispositivi: vince la modifica più recente
        if ("code" in b) part.code = String(part.code).trim().toUpperCase();
        if ("alt_codes" in b || "code" in b) part.alt_codes = cleanAlt(part.alt_codes, part.code);
        if (part.purchase_price !== oldPrice && !part.vehicle_id) d.prices.unshift({ id: newId(), part_id: part.id, price: part.purchase_price, quantity: null, supplier: part.supplier, kind: "modifica", user_name: user?.name ?? "", date: nowIso() });
        if (Math.abs(part.quantity - before) > 0.001) await logMove(part, "rettifica", part.quantity - before, user);
        let warn = "";
        if (part.vehicle_id) {
          if (part.quantity - before > 0.001) warn = await drawFromWorkshop(part, r2(part.quantity - before), user);
          else ensureWorkshopCard(d.parts, part);
        }
        await save();
        return warn ? { ...part, workshop_note: warn } : part;
      }
    }
    if (seg[2] === "stock" && method === "POST") {
      const nq = Math.max(0, r2(part.quantity + Number(body?.delta ?? 0)));
      const diff = nq - part.quantity;
      part.quantity = nq;
      if (Math.abs(diff) > 0.001) await logMove(part, diff > 0 ? "carico" : "scarico", diff, user);
      const warn = part.vehicle_id && diff > 0.001 ? await drawFromWorkshop(part, r2(diff), user) : "";
      await save();
      return warn ? { ...part, workshop_note: warn } : part;
    }
    if (seg[2] === "transfer" && method === "POST") {
      const to = String(body?.to ?? "officina");
      const dest = await moveStock(part, to === "officina" ? null : to, Number(body?.quantity ?? 0), user);
      await save();
      return { source: part, destination_id: dest };
    }
    if (seg[2] === "copy" && method === "POST") {
      const to = String(body?.to ?? "same");
      const dest = to === "same" ? part.vehicle_id : to === "officina" ? null : to;
      const same = (part.vehicle_id || null) === (dest || null);
      const c: LPart = { ...part, id: newId(), name: part.name + (same ? " (copia)" : ""), quantity: 0, vehicle_id: dest || null, created_at: nowIso() };
      d.parts.push(c);
      await save();
      return c;
    }
    if (seg[2] === "equivalents" && method === "GET") {
      const mine = new Set([part.code, ...(part.alt_codes ?? []).map((a) => a.code)].map(norm).filter(Boolean));
      const out = [];
      for (const x of d.parts) {
        if (x.deleted_at || x.id === part.id) continue;
        const codes: [string, string][] = [[x.code, "Principale"], ...(x.alt_codes ?? []).map((a) => [a.code, a.label] as [string, string])];
        const matched = codes.filter(([c]) => c && mine.has(norm(c))).map(([code, label]) => ({ code, label }));
        if (matched.length) out.push({ ...x, warehouse: await whName(x.vehicle_id), matched });
      }
      return out.sort((a, b) => Number(a.quantity <= 0) - Number(b.quantity <= 0) || Number(!!a.vehicle_id) - Number(!!b.vehicle_id) || b.quantity - a.quantity);
    }
    if (seg[2] === "prices" && method === "GET") {
      let entries = d.prices.filter((e) => e.part_id === part.id).sort((a, b) => String(b.date).localeCompare(String(a.date)));
      if (!entries.length && part.purchase_price) entries = [{ id: "attuale", price: part.purchase_price, quantity: null, supplier: part.supplier, kind: "iniziale", user_name: "", date: part.created_at }];
      const years: Record<number, { prices: number[]; w: number; q: number; s: Set<string> }> = {};
      for (const e of entries) {
        const y = (years[new Date(String(e.date)).getFullYear()] ??= { prices: [], w: 0, q: 0, s: new Set() });
        y.prices.push(Number(e.price));
        if (e.quantity) {
          y.w += Number(e.price) * Number(e.quantity);
          y.q += Number(e.quantity);
        }
        if (e.supplier) y.s.add(String(e.supplier));
      }
      let prev: number | null = null;
      const yrs = Object.keys(years).map(Number).sort().map((yr) => {
        const y = years[yr];
        const avg = r2(y.q ? y.w / y.q : y.prices.reduce((a, b) => a + b, 0) / y.prices.length);
        const row = { year: yr, avg, min: Math.min(...y.prices), max: Math.max(...y.prices), count: y.prices.length, quantity: r2(y.q), suppliers: [...y.s].sort(), change_pct: prev ? Math.round(((avg - prev) / prev) * 1000) / 10 : null };
        prev = avg;
        return row;
      });
      const comp: Record<string, { supplier: string; last_price: number; last_date: unknown; min_price: number; count: number; best?: boolean }> = {};
      for (const e of entries) {
        if (!e.supplier || e.kind === "modifica") continue;
        const k = String(e.supplier).toLowerCase();
        const c = (comp[k] ??= { supplier: String(e.supplier), last_price: Number(e.price), last_date: e.date, min_price: Number(e.price), count: 0 });
        c.min_price = Math.min(c.min_price, Number(e.price));
        c.count++;
      }
      const sup = Object.values(comp).sort((a, b) => a.last_price - b.last_price);
      sup.forEach((c, i) => (c.best = i === 0 && sup.length > 1));
      return { current: part.purchase_price, entries, years: yrs.reverse(), suppliers: sup };
    }
    return undefined; // acquisti con fattura ecc.: server
  }

  if (seg[0] === "moves" && method === "GET") {
    let list = d.moves;
    const pid = q.get("part_id");
    const wh = q.get("warehouse");
    const kind = q.get("kind");
    if (pid) list = list.filter((m) => m.part_id === pid || (m.part_ids as string[] | undefined)?.includes(pid));
    if (wh) list = list.filter((m) => (m.warehouses as string[] | undefined)?.includes(wh));
    if (kind) list = list.filter((m) => m.kind === kind);
    return list.slice(0, Number(q.get("limit") || 200));
  }

  if (seg[0] === "vans" && seg[1]) {
    const vid = seg[1];
    if (seg[2] === "loadlist") {
      if (seg.length === 3 && method === "GET") {
        const items = d.load_items.filter((x) => x.vehicle_id === vid).sort((a, b) => Number(!!a.loaded) - Number(!!b.loaded) || String(a.created_at).localeCompare(String(b.created_at)));
        return Promise.all(items.map(loadOut));
      }
      if (seg.length === 3 && method === "POST") {
        const part = await getPart(String(body?.part_id));
        if (part.vehicle_id) throw new LocalError("Scegli un ricambio del magazzino officina");
        const qty = r2(Number(body?.quantity ?? 0));
        let it = d.load_items.find((x) => x.vehicle_id === vid && x.part_id === part.id && !x.loaded);
        if (it) it.quantity = r2(Number(it.quantity) + qty);
        else {
          it = { id: newId(), vehicle_id: vid, part_id: part.id, name: part.name, code: part.code, quantity: qty, loaded: false, jobs: [], created_at: nowIso() };
          d.load_items.push(it);
        }
        await save();
        return loadOut(it);
      }
      if (seg.length === 3 && method === "DELETE") {
        const all = q.get("only_loaded") === "0";
        d.load_items = d.load_items.filter((x) => !(x.vehicle_id === vid && (all || x.loaded)));
        await save();
        return null;
      }
      const it = d.load_items.find((x) => x.id === seg[3] && x.vehicle_id === vid);
      if (!it) throw new LocalError("Voce non trovata", 404);
      if (seg[4] === "load" && method === "POST") {
        if (it.loaded) throw new LocalError("Voce già caricata", 409);
        await moveStock(await getPart(String(it.part_id)), vid, Number(it.quantity), user, "Lista di carico");
        Object.assign(it, { loaded: true, loaded_at: nowIso(), loaded_by: user?.name || user?.email || "" });
        await save();
        return loadOut(it);
      }
      if (seg.length === 4 && method === "DELETE") {
        d.load_items = d.load_items.filter((x) => x !== it);
        await save();
        return null;
      }
      if (seg.length === 4 && method === "PATCH") {
        if (body?.quantity) it.quantity = r2(Number(body.quantity));
        it.updated_at = nowIso();
        await save();
        return loadOut(it);
      }
    }
    if (seg[2] === "inventory" && method === "POST") {
      const items = (body?.items as { part_id: string; counted: number }[]) ?? [];
      const checked = await Promise.all(items.map(async (i) => ({ i, p: await getPart(i.part_id) })));
      const fixed = [];
      for (const { i, p } of checked) {
        if (p.vehicle_id !== vid) throw new LocalError(`${p.name}: non è in questo furgone`);
        const diff = r2(i.counted - p.quantity);
        if (Math.abs(diff) < 0.001) continue;
        const was = p.quantity;
        p.quantity = r2(i.counted);
        await logMove(p, "inventario", diff, user, { note: `Contati ${i.counted}, erano ${was}` });
        fixed.push({ part_id: p.id, name: p.name, diff });
      }
      await save();
      return { fixed };
    }
    if (seg[2] === "refill" && method === "GET") {
      const out = [];
      for (const p of d.parts.filter((x) => !x.deleted_at && x.vehicle_id === vid && x.min_stock > 0 && x.quantity <= x.min_stock)) {
        const twin = findTwin(d.parts, p, null);
        const need = r2(2 * p.min_stock - p.quantity);
        out.push({ part_id: p.id, name: p.name, code: p.code, quantity: p.quantity, min_stock: p.min_stock, target: 2 * p.min_stock, need, workshop_available: twin?.quantity ?? 0, proposed: r2(Math.max(0, Math.min(need, twin?.quantity ?? 0))) });
      }
      return out;
    }
    if (seg[2] === "refill" && method === "POST") {
      const moved = [];
      const errors = [];
      for (const it of (body?.items as { part_id: string; quantity: number }[]) ?? []) {
        const van = await getPart(it.part_id);
        const twin = findTwin(d.parts, van, null);
        if (!twin) {
          errors.push(`${van.name}: non presente in officina`);
          continue;
        }
        try {
          await moveStock(twin, vid, it.quantity, user, "Ricarica furgone");
          moved.push({ name: van.name, quantity: it.quantity });
        } catch (e) {
          errors.push((e as Error).message);
        }
      }
      await save();
      return { moved, errors };
    }
  }
  return undefined;
}

// Ricambi nei lavori (i lavori restano sul server): scarico/reso sul telefono
export async function localJobPart(job: Doc, partId: string, qty: number, user: User) {
  const part = await getPart(partId);
  qty = r2(qty);
  if (part.quantity < qty) throw new LocalError(`Giacenza insufficiente: disponibili ${part.quantity} pz`);
  part.quantity = r2(part.quantity - qty);
  await logMove(part, "lavoro", -qty, user, { job });
  await save();
  return { name: part.name, code: part.code, warehouse: await whName(part.vehicle_id), unit_price: part.sale_price || 0 };
}

export async function localJobPartReturn(job: Doc, line: { part_id: string; quantity: number }, user: User) {
  const part = (await db()).parts.find((x) => x.id === line.part_id && !x.deleted_at);
  if (!part) return;
  part.quantity = r2(part.quantity + line.quantity);
  await logMove(part, "reso", line.quantity, user, { job });
  await save();
}
