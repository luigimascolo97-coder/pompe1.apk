// Diesel AI operativo: Gemini legge i dati del telefono e PROPONE operazioni (articoli, prezzi, fornitori, lavori, mezzi, rifornimenti).
// Niente viene scritto da solo: ogni proposta compare in anteprima e si applica solo con "Conferma" (tramite la stessa API locale dell'app).

import { api } from "@/src/lib/api";
import { officinaMatch } from "@/src/local/warehouse";

export interface AiAction {
  id: string;
  type: string;
  summary: string;
  data: Record<string, unknown>;
}

type Rec = Record<string, unknown>;
const eur = (n: unknown) => `${(Number(n) || 0).toFixed(2).replace(".", ",")} €`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const rid = () => Math.random().toString(36).slice(2, 10);
const s = (v: unknown) => String(v ?? "").trim();
const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(",", ".")) : Number(v);
  return isFinite(n) ? n : 0;
};

async function safe<T>(p: Promise<T>, fallback: T): Promise<T> {
  try {
    return await Promise.race([p, new Promise<T>((ok) => setTimeout(() => ok(fallback), 6000))]);
  } catch {
    return fallback;
  }
}

// --- dati del telefono passati a Gemini (compatti) ---
export async function buildDataContext(): Promise<string> {
  const year = new Date().getFullYear();
  const [parts, suppliers, vehicles, jobs, customers, costs, expenses] = await Promise.all([
    safe(api.get<Rec[]>("/api/parts?warehouse=officina"), []),
    safe(api.get<Rec[]>("/api/suppliers"), []),
    safe(api.get<Rec[]>("/api/vehicles"), []),
    safe(api.get<Rec[]>("/api/jobs"), []),
    safe(api.get<Rec[]>("/api/customers"), []),
    safe(api.get<{ vehicles?: Rec[] }>(`/api/vehicles/costs?year=${year}`), {} as { vehicles?: Rec[] }),
    safe(api.get<{ items?: Rec[] }>("/api/expenses"), {} as { items?: Rec[] }),
  ]);
  const ctx = {
    magazzino_officina: (Array.isArray(parts) ? parts : []).slice(0, 400).map((p) => ({ id: p.id, nome: p.name, codice: p.code, qta: p.quantity, acquisto: p.purchase_price, vendita: p.sale_price, fornitore: p.supplier, min: p.min_stock })),
    fornitori: (Array.isArray(suppliers) ? suppliers : []).slice(0, 100).map((x) => ({ nome: x.name, tel: x.phone })),
    mezzi: (Array.isArray(vehicles) ? vehicles : []).slice(0, 50).map((v) => ({ id: v.id, nome: v.name, targa: v.plate })),
    lavori: (Array.isArray(jobs) ? jobs : []).slice(0, 60).map((j) => ({ id: j.id, cliente: j.customer_name, mezzo: j.vehicle, descrizione: s(j.description).slice(0, 120), stato: j.status, prezzo: j.price, data: j.scheduled_date })),
    costi_mezzi_anno: (costs?.vehicles ?? []).map((v) => ({ mezzo: v.name, totale: v.total, gasolio: v.fuel_total, litri: v.liters, km: v.km_driven,
      voci: ((v.items as Rec[]) ?? []).slice(0, 60).map((i) => ({ data: i.date, tipo: i.kind, importo: i.amount, litri: i.liters, km: i.km })) })),
    spese: (expenses?.items ?? []).slice(0, 80).map((e) => ({ data: e.date, descrizione: e.description, categoria: e.category, importo: e.amount, pagata: e.paid })),
    clienti: (Array.isArray(customers) ? customers : []).slice(0, 150).map((c) => ({ id: c.id, nome: c.name, tel: c.phone })),
  };
  return JSON.stringify(ctx).slice(0, 60000);
}

export const ACTIONS_PROMPT = `
Hai accesso in lettura ai dati dell'officina salvati sul telefono (JSON qui sotto). Puoi analizzarli, fare riepiloghi e controlli di coerenza
(scorte sotto il minimo, prezzi di vendita più bassi dell'acquisto, codici doppi, lavori senza prezzo, ecc.) e analizzare spese,
rifornimenti e costi dei mezzi (andamento, consumi €/km e €/litro, voci anomale). Puoi proporre aggiornamenti multipli in un'unica risposta.
Quando leggi una fattura, un DDT, una nota o un testo con articoli, oppure quando l'utente ti chiede di aggiungere/modificare dati,
NON dire mai che hai salvato qualcosa: tu proponi soltanto, l'utente conferma con un tasto. Aggiungi alla FINE della risposta un unico blocco:
\`\`\`azioni
{"documento":{"fornitore":"","numero":"","data":"AAAA-MM-GG"},
 "articoli":[{"nome":"","codice":"","quantita":0,"prezzo_unitario":0}],
 "azioni":[{"tipo":"...", "dati":{...}}]}
\`\`\`
"articoli" = righe lette dal documento (prezzo unitario netto senza IVA). Se il documento va caricato in magazzino usa l'azione "carico_officina" (lo propone il sistema, non serve che la scrivi).
Tipi di azione e dati (usa gli id presenti nei dati quando modifichi):
- "aggiorna_prezzo": {"part_id","acquisto"?,"vendita"?}
- "modifica_articolo": {"part_id","nome"?,"codice"?,"fornitore"?,"scorta_minima"?,"posizione"?,"vendita"?}
- "nuovo_articolo": {"nome","codice","quantita","acquisto","vendita","fornitore"} (sempre in magazzino Officina)
- "nuovo_fornitore": {"nome","telefono"?,"email"?,"note"?}
- "nuovo_cliente": {"nome","telefono"?,"email"?,"note"?}
- "nuovo_lavoro": {"customer_id","mezzo","descrizione","prezzo"?,"data"?}
- "modifica_lavoro": {"job_id","stato"? (da_fare|in_corso|collaudo|in_sospeso|completato),"prezzo"?,"note"?,"descrizione"?,"data"?}
- "rifornimento": {"vehicle_id","importo","litri"?,"prezzo_litro"?,"km"?,"data"?}
Ometti il blocco se non ci sono articoli né azioni. Non inventare id, prezzi o codici.`;

// estrae il blocco ```azioni``` dalla risposta
export function splitActions(reply: string): { text: string; payload: Rec | null } {
  const m = reply.match(/```azioni\s*([\s\S]*?)```/i);
  if (!m) return { text: reply, payload: null };
  try {
    const payload = JSON.parse(m[1]) as Rec;
    return { text: reply.replace(m[0], "").trim(), payload };
  } catch {
    return { text: reply.replace(m[0], "").trim(), payload: null };
  }
}

// confronto prezzi con il magazzino officina + proposte (anteprime leggibili create qui, non da Gemini)
export async function prepareActions(payload: Rec | null): Promise<{ note: string; actions: AiAction[] }> {
  if (!payload) return { note: "", actions: [] };
  const actions: AiAction[] = [];
  const lines: string[] = [];
  const doc = (payload.documento as Rec) ?? {};
  const supplier = s(doc.fornitore);
  const rows: Rec[] = [];
  for (const a of ((payload.articoli as Rec[]) ?? []).slice(0, 80)) {
    const name = s(a.nome);
    const code = s(a.codice);
    if (!name && !code) continue;
    const qty = num(a.quantita);
    const price = r2(num(a.prezzo_unitario));
    const twin = await officinaMatch(name || code, code);
    rows.push({ name: name || code, code, quantity: qty, net_price: twin ? 0 : price, part_id: twin?.id });
    if (!twin) {
      lines.push(`- **${name || code}**${code ? ` (${code})` : ""}: nuovo articolo · ${eur(price)}`);
      continue;
    }
    const cur = r2(twin.purchase_price || 0);
    const diff = r2(price - cur);
    if (price > 0 && Math.abs(diff) >= 0.01) {
      const pct = cur > 0 ? ` (${diff > 0 ? "+" : ""}${Math.round((diff / cur) * 100)}%)` : "";
      lines.push(`- **${twin.name}**${twin.code ? ` (${twin.code})` : ""}: attuale ${eur(cur)} → nuovo ${eur(price)} · ${diff > 0 ? "+" : ""}${eur(diff)}${pct}`);
      actions.push({ id: rid(), type: "aggiorna_prezzo", summary: `Prezzo acquisto ${twin.name}: ${eur(cur)} → ${eur(price)}`, data: { part_id: twin.id, acquisto: price } });
    } else lines.push(`- **${twin.name}**${twin.code ? ` (${twin.code})` : ""}: prezzo invariato ${eur(cur)}`);
  }
  const loadRows = rows.filter((r) => num(r.quantity) > 0);
  if (loadRows.length) {
    const tot = loadRows.reduce((t, r) => t + num(r.quantity), 0);
    actions.unshift({
      id: rid(), type: "carico_officina",
      summary: `Carica ${loadRows.length} articoli (${tot} pz) nel Magazzino Officina${supplier ? ` · fornitore ${supplier}` : ""} (prezzi esistenti non cambiati)`,
      data: { supplier, doc_number: s(doc.numero), doc_date: s(doc.data), rows: loadRows },
    });
  }
  for (const a of ((payload.azioni as Rec[]) ?? []).slice(0, 30)) {
    const act = await describe(s(a.tipo), (a.dati as Rec) ?? {});
    if (act) actions.push(act);
  }
  const note = lines.length ? `\n\n**Confronto prezzi con il Magazzino Officina**\n${lines.join("\n")}\n\n_I prezzi non vengono cambiati in automatico: scegli tu cosa confermare._` : "";
  return { note, actions };
}

async function describe(type: string, d: Rec): Promise<AiAction | null> {
  const mk = (summary: string) => ({ id: rid(), type, summary, data: d });
  const part = async () => (s(d.part_id) ? await safe(api.get<Rec>(`/api/parts/${s(d.part_id)}`), null as Rec | null) : null);
  switch (type) {
    case "aggiorna_prezzo": {
      const p = await part();
      if (!p) return null;
      const bits = [d.acquisto != null ? `acquisto ${eur(p.purchase_price)} → ${eur(d.acquisto)}` : "", d.vendita != null ? `vendita ${eur(p.sale_price)} → ${eur(d.vendita)}` : ""].filter(Boolean);
      return bits.length ? mk(`Prezzo ${p.name}: ${bits.join(", ")}`) : null;
    }
    case "modifica_articolo": {
      const p = await part();
      if (!p) return null;
      const f = Object.entries(d).filter(([k]) => k !== "part_id").map(([k, v]) => `${k.replace("_", " ")}: ${s(v)}`);
      return f.length ? mk(`Modifica ${p.name} · ${f.join(", ")}`) : null;
    }
    case "nuovo_articolo":
      return s(d.nome) ? mk(`Nuovo articolo in Officina: ${s(d.nome)}${s(d.codice) ? ` (${s(d.codice)})` : ""} · ${num(d.quantita)} pz · acquisto ${eur(d.acquisto)}`) : null;
    case "nuovo_fornitore":
      return s(d.nome) ? mk(`Nuovo fornitore: ${s(d.nome)}${s(d.telefono) ? ` · ${s(d.telefono)}` : ""}`) : null;
    case "nuovo_cliente":
      return s(d.nome) ? mk(`Nuovo cliente: ${s(d.nome)}${s(d.telefono) ? ` · ${s(d.telefono)}` : ""}`) : null;
    case "nuovo_lavoro": {
      const c = s(d.customer_id) ? await safe(api.get<Rec>(`/api/customers/${s(d.customer_id)}`), null as Rec | null) : null;
      return c ? mk(`Nuovo lavoro per ${s(c.name)}: ${s(d.descrizione) || s(d.mezzo)}${d.prezzo ? ` · ${eur(d.prezzo)}` : ""}`) : null;
    }
    case "modifica_lavoro": {
      const j = s(d.job_id) ? await safe(api.get<Rec>(`/api/jobs/${s(d.job_id)}`), null as Rec | null) : null;
      if (!j) return null;
      const f = Object.entries(d).filter(([k]) => k !== "job_id").map(([k, v]) => `${k}: ${k === "prezzo" ? eur(v) : s(v)}`);
      return f.length ? mk(`Lavoro ${s(j.customer_name)} (${s(j.description).slice(0, 40)}) · ${f.join(", ")}`) : null;
    }
    case "rifornimento": {
      if (!s(d.vehicle_id) || !(num(d.importo) > 0)) return null;
      const v = ((await safe(api.get<Rec[]>("/api/vehicles"), [])) ?? []).find((x) => x.id === d.vehicle_id);
      return v ? mk(`Rifornimento ${s(v.name)}: ${eur(d.importo)}${d.litri ? ` · ${num(d.litri)} L` : ""}${d.data ? ` · ${s(d.data)}` : ""}`) : null;
    }
  }
  return null;
}

// esegue SOLO le azioni confermate dall'utente
export async function runActions(actions: AiAction[]): Promise<{ id: string; ok: boolean; message: string }[]> {
  const out: { id: string; ok: boolean; message: string }[] = [];
  for (const a of actions) {
    const d = a.data;
    try {
      let message = "Fatto";
      if (a.type === "carico_officina") {
        const r = await api.post<{ updated: number; created: number }>("/api/parts/scan/apply", { ...d, warehouse: "officina", vehicle_id: null });
        message = `Officina: ${r.created} nuovi, ${r.updated} aggiornati`;
      } else if (a.type === "aggiorna_prezzo") {
        await api.patch(`/api/parts/${s(d.part_id)}`, { ...(d.acquisto != null ? { purchase_price: num(d.acquisto) } : {}), ...(d.vendita != null ? { sale_price: num(d.vendita) } : {}) });
        message = "Prezzo aggiornato";
      } else if (a.type === "modifica_articolo") {
        const b: Rec = {};
        if (d.nome != null) b.name = s(d.nome);
        if (d.codice != null) b.code = s(d.codice);
        if (d.fornitore != null) b.supplier = s(d.fornitore);
        if (d.scorta_minima != null) b.min_stock = num(d.scorta_minima);
        if (d.posizione != null) b.location = s(d.posizione);
        if (d.vendita != null) b.sale_price = num(d.vendita);
        await api.patch(`/api/parts/${s(d.part_id)}`, b);
        message = "Articolo aggiornato";
      } else if (a.type === "nuovo_articolo") {
        await api.post("/api/parts", { name: s(d.nome), code: s(d.codice), quantity: num(d.quantita), purchase_price: num(d.acquisto), sale_price: num(d.vendita), supplier: s(d.fornitore), vehicle_id: null });
        message = "Articolo in Officina";
      } else if (a.type === "nuovo_fornitore") {
        await api.post("/api/suppliers", { name: s(d.nome), phone: s(d.telefono), email: s(d.email), notes: s(d.note) });
        message = "Fornitore salvato";
      } else if (a.type === "nuovo_cliente") {
        await api.post("/api/customers", { name: s(d.nome), phone: s(d.telefono), email: s(d.email), notes: s(d.note) });
        message = "Cliente salvato";
      } else if (a.type === "nuovo_lavoro") {
        await api.post("/api/jobs", { customer_id: s(d.customer_id), vehicle: s(d.mezzo), description: s(d.descrizione), price: num(d.prezzo), scheduled_date: s(d.data) || null });
        message = "Lavoro creato";
      } else if (a.type === "modifica_lavoro") {
        const b: Rec = {};
        if (d.stato != null) b.status = s(d.stato);
        if (d.prezzo != null) b.price = num(d.prezzo);
        if (d.note != null) b.notes = s(d.note);
        if (d.descrizione != null) b.description = s(d.descrizione);
        if (d.data != null) b.scheduled_date = s(d.data);
        await api.patch(`/api/jobs/${s(d.job_id)}`, b);
        message = "Lavoro aggiornato";
      } else if (a.type === "rifornimento") {
        const amount = num(d.importo);
        const liters = num(d.litri) || null;
        await api.post(`/api/vehicles/${s(d.vehicle_id)}/costs`, {
          kind: "carburante", amount, liters, price_per_liter: num(d.prezzo_litro) || (liters ? r2(amount / liters) : null), km: num(d.km) || null,
          date: s(d.data) || new Date().toISOString().slice(0, 10), notes: "Da Diesel AI",
        });
        message = "Rifornimento salvato";
      } else throw new Error("Operazione non riconosciuta");
      out.push({ id: a.id, ok: true, message });
    } catch (e) {
      out.push({ id: a.id, ok: false, message: e instanceof Error ? e.message : "Errore" });
    }
  }
  return out;
}
