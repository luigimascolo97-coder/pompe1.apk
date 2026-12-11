// Controllo archivio: centro proattivo che trova anomalie nei dati del telefono, ordinate per sezione e priorità.
// Ogni segnalazione ha un'azione rapida (con anteprima e conferma, o mini-box numerico) per risolverla sul posto.
import { api } from "@/src/lib/api";
import { classify, NO_WAREHOUSE, UTILITY_LINE } from "@/src/lib/finance";
import { getPrefs } from "@/src/lib/prefs";
import { db } from "@/src/local/store";
import { myTractors, upsertTractor } from "@/src/local/tractors";

export const SECTIONS = ["Anomalie dati", "Scadenze e Contabilità", "Magazzino Officina & Furgone", "Mezzi storici & Integrità"] as const;
export type Section = (typeof SECTIONS)[number];

export type Fix =
  | { kind: "confirm"; label: string; preview: string; run: () => Promise<void> }
  | { kind: "amount"; label: string; preview: string; initial?: number; run: (value: number) => Promise<void> };

export interface Issue {
  id: string;
  section: Section;
  severity: "alta" | "media" | "bassa";
  title: string;
  detail: string;
  open?: string;
  fix?: Fix;
}

const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const today = () => new Date().toISOString().slice(0, 10);
const inDays = (d: number) => new Date(Date.now() + d * 86400000).toISOString().slice(0, 10);
type Rec = Record<string, unknown>;

export async function checkArchive(markup = 0.3): Promise<Issue[]> {
  const out: Issue[] = [];
  const parts = (await db()).parts.filter((p) => !p.deleted_at);
  const minStock = getPrefs().minStock;
  const [jobs, customers, expRes, invoices, vehicles, costs] = await Promise.all([
    api.get<Rec[]>("/api/jobs").catch(() => [] as Rec[]),
    api.get<Rec[]>("/api/customers").catch(() => [] as Rec[]),
    api.get<{ items: Rec[] }>("/api/expenses").catch(() => ({ items: [] as Rec[] })),
    api.get<Rec[]>("/api/invoices").catch(() => [] as Rec[]),
    api.get<Rec[]>("/api/vehicles").catch(() => [] as Rec[]),
    api.get<{ vehicles: Rec[] }>(`/api/vehicles/costs?year=${new Date().getFullYear()}`).catch(() => ({ vehicles: [] as Rec[] })),
  ]);

  // --- Anomalie dati ---
  // scadenze bollo / revisione / assicurazione di tutti i veicoli (anche auto personali)
  for (const v of vehicles ?? []) {
    for (const [k, label] of [["bollo_expiry", "Bollo"], ["revisione_expiry", "Revisione"], ["insurance_expiry", "Assicurazione"]] as const) {
      const due = String(v[k] ?? "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(due) || due > inDays(30)) continue;
      const late = due < today();
      out.push({ id: `veh-${k}-${v.id}`, section: "Scadenze e Contabilità", severity: late ? "alta" : "media", title: `${late ? "Scaduta" : "In scadenza"}: ${label} ${String(v.name ?? "")}`, detail: `${v.vehicle_type === "personale" ? "Auto personale" : "Furgone aziendale"}${v.plate ? ` · ${String(v.plate)}` : ""} · ${due}`, open: `/veicolo/${v.id}` });
    }
  }
  for (const j of jobs ?? []) {
    const who = String(j.customer_name || "Senza cliente");
    const what = String(j.description ?? "").slice(0, 60);
    if (["completato", "consegnato"].includes(String(j.status)) && !Number(j.price))
      out.push({
        id: `job-price-${j.id}`, section: "Anomalie dati", severity: "alta", title: "Lavoro completato senza importo", detail: `${who} · ${j.vehicle || ""} ${what}`.trim(), open: `/lavoro/${j.id}`,
        fix: { kind: "amount", label: "Aggiungi prezzo", preview: `Importo del lavoro di ${who}`, run: async (v) => void (await api.patch(`/api/jobs/${j.id}`, { price: v })) },
      });
    if (["completato", "consegnato"].includes(String(j.status)) && j.to_invoice === true)
      out.push({
        id: `job-toinv-${j.id}`, section: "Anomalie dati", severity: "media", title: "Completato ancora segnato \"Da fatturare\"", detail: `${who} · ${what}`, open: `/lavoro/${j.id}`,
        fix: { kind: "confirm", label: "Segna non da fatturare", preview: `Tolgo il promemoria "Da fatturare" dal lavoro di ${who} (nessuna fattura viene emessa).`, run: async () => void (await api.patch(`/api/jobs/${j.id}`, { to_invoice: false })) },
      });
    if (!j.customer_id) out.push({ id: `job-cust-${j.id}`, section: "Anomalie dati", severity: "media", title: "Lavoro senza cliente", detail: what || "—", open: `/lavoro/${j.id}` });
    if (!String(j.vehicle ?? "").trim() && !String(j.plate ?? "").trim()) out.push({ id: `job-veh-${j.id}`, section: "Anomalie dati", severity: "bassa", title: "Lavoro senza mezzo", detail: `${who} · ${what}`, open: `/lavoro/${j.id}` });
  }
  const seenNames = new Map<string, Rec>();
  for (const c of customers ?? []) {
    if (!String(c.phone ?? "").trim()) out.push({ id: `cust-phone-${c.id}`, section: "Anomalie dati", severity: "bassa", title: `${c.name}: manca il telefono`, detail: "Serve per riepiloghi e avvisi", open: `/cliente/${c.id}` });
    const k = norm(c.name);
    if (k && seenNames.has(k)) out.push({ id: `cust-dup-${c.id}`, section: "Mezzi storici & Integrità", severity: "media", title: `Possibile cliente doppio: ${c.name}`, detail: "Due schede con lo stesso nome", open: `/cliente/${c.id}` });
    else if (k) seenNames.set(k, c);
  }

  // --- Scadenze e Contabilità ---
  for (const e of expRes?.items ?? []) {
    if (e.paid || !e.due_date) continue;
    const due = String(e.due_date);
    if (due > inDays(7)) continue;
    const late = due < today();
    out.push({
      id: `exp-due-${e.id}`, section: "Scadenze e Contabilità", severity: late ? "alta" : "media", title: `${late ? "Scaduta" : "In scadenza"}: ${e.title || e.category}`,
      detail: `${e.supplier ? `${e.supplier} · ` : ""}${eur(Number(e.amount) || 0)} · scade il ${due}`, open: "/spese",
      fix: { kind: "confirm", label: "Segna pagata", preview: `Segno pagata "${e.title || e.category}" da ${eur(Number(e.amount) || 0)} con data di oggi.`, run: async () => void (await api.post(`/api/expenses/${e.id}/pay`, {})) },
    });
  }
  for (const i of invoices ?? []) {
    const rest = r2((Number(i.amount) || 0) - (Number(i.paid_amount) || 0));
    if (i.status === "pagata" || rest <= 0 || !i.due_date || String(i.due_date) >= today()) continue;
    out.push({
      id: `inv-due-${i.id}`, section: "Scadenze e Contabilità", severity: "alta", title: `Da incassare (scaduta): fattura ${i.number}`, detail: `${i.customer_name} · ${eur(rest)} · scaduta il ${i.due_date}`, open: `/fattura/${i.id}`,
      fix: { kind: "confirm", label: "Segna incassata", preview: `Registro l'incasso di ${eur(rest)} sulla fattura ${i.number} di ${i.customer_name}.`, run: async () => void (await api.post(`/api/invoices/${i.id}/payments`, { amount: rest, method: "bonifico", note: "Da Controllo archivio" })) },
    });
  }
  for (const j of jobs ?? []) {
    if (["completato", "consegnato"].includes(String(j.status)) && Number(j.price) > 0 && !j.invoice_id)
      out.push({ id: `job-bill-${j.id}`, section: "Scadenze e Contabilità", severity: "bassa", title: "Lavoro completato da incassare/fatturare", detail: `${j.customer_name} · ${eur(Number(j.price))}`, open: `/lavoro/${j.id}` });
  }

  // --- Magazzino Officina & Furgone ---
  const vans = (vehicles ?? []).filter((v) => v.id);
  for (const p of parts) {
    const where = p.vehicle_id ? "Furgone" : "Officina";
    const S: Section = "Magazzino Officina & Furgone";
    // voce di bolletta/utenza/consulenza finita per errore tra gli articoli
    if (!p.vehicle_id && (UTILITY_LINE.test(p.name) || NO_WAREHOUSE.includes(classify(p.supplier ?? "")))) {
      const amount = r2((p.purchase_price || 0) * Math.max(1, p.quantity || 0));
      const cat = NO_WAREHOUSE.includes(classify(p.supplier ?? "")) ? classify(p.supplier ?? "") : classify("", [{ name: p.name }]);
      out.push({
        id: `util-${p.id}`, section: S, severity: "alta", title: `Non è un ricambio: ${p.name}`, detail: `${p.supplier || "—"} · sembra una voce di bolletta/utenza/consulenza`, open: `/ricambio/${p.id}`,
        fix: { kind: "confirm", label: "Sposta in spese", preview: `Elimino "${p.name}" dal Magazzino Officina e registro una spesa "${cat}" di ${eur(amount)}${p.supplier ? ` (${p.supplier})` : ""} da pagare.`, run: async () => {
          await api.post("/api/expenses", { category: cat, title: `${p.supplier || "Fornitore"} · ${p.name}`.slice(0, 120), amount, due_date: today(), supplier: (p.supplier ?? "").slice(0, 80), recurrence: "none", notes: "Spostata dal magazzino (Controllo archivio)" });
          await api.delete(`/api/parts/${p.id}`);
        } },
      });
      continue;
    }
    if (!p.vehicle_id && p.purchase_price > 0 && p.sale_price > 0 && p.sale_price < p.purchase_price) {
      const sale = r2(p.purchase_price * (1 + markup));
      out.push({ id: `sale-low-${p.id}`, section: S, severity: "alta", title: `${p.name}: vendita sotto l'acquisto`, detail: `acquisto ${eur(p.purchase_price)}, vendita ${eur(p.sale_price)}`, open: `/ricambio/${p.id}`,
        fix: { kind: "amount", label: "Correggi vendita", initial: sale, preview: `Nuovo prezzo di vendita di "${p.name}" (proposto: acquisto + ${Math.round(markup * 100)}%)`, run: async (v) => void (await api.patch(`/api/parts/${p.id}`, { sale_price: v })) } });
    } else if (!p.vehicle_id && p.purchase_price > 0 && !p.sale_price) {
      const sale = r2(p.purchase_price * (1 + markup));
      out.push({ id: `sale-miss-${p.id}`, section: S, severity: "media", title: `${p.name}: manca il prezzo di vendita`, detail: `acquisto ${eur(p.purchase_price)}`, open: `/ricambio/${p.id}`,
        fix: { kind: "amount", label: "Aggiungi prezzo", initial: sale, preview: `Prezzo di vendita di "${p.name}"`, run: async (v) => void (await api.patch(`/api/parts/${p.id}`, { sale_price: v })) } });
    }
    if (!p.vehicle_id && !p.purchase_price) out.push({ id: `buy-miss-${p.id}`, section: S, severity: "media", title: `${p.name}: manca il prezzo d'acquisto`, detail: p.supplier || where, open: `/ricambio/${p.id}`,
      fix: { kind: "amount", label: "Aggiungi prezzo", preview: `Prezzo d'acquisto di "${p.name}"`, run: async (v) => void (await api.patch(`/api/parts/${p.id}`, { purchase_price: v })) } });
    if (p.quantity < 0) out.push({ id: `neg-${p.id}`, section: S, severity: "alta", title: `${p.name}: quantità negativa`, detail: `${where} · ${p.quantity} pz`, open: `/ricambio/${p.id}`,
      fix: { kind: "amount", label: "Rettifica giacenza", initial: 0, preview: `Giacenza reale di "${p.name}" (${where})`, run: async (v) => void (await api.patch(`/api/parts/${p.id}`, { quantity: v })) } });
    const min = p.min_stock || minStock;
    if (!p.vehicle_id && p.quantity >= 0 && min > 0 && p.quantity <= min) out.push({ id: `low-${p.id}`, section: S, severity: "bassa", title: `Scorta bassa: ${p.name}`, detail: `${p.quantity} pz (minimo ${min})`, open: "/scorte" });
  }
  // pezzi usati spesso nei lavori ma assenti dal furgone
  if (vans.length) {
    const used = new Map<string, number>();
    for (const j of jobs ?? []) for (const l of (j.parts as Rec[]) ?? []) used.set(norm(l.code) || norm(l.name), (used.get(norm(l.code) || norm(l.name)) ?? 0) + 1);
    const onVan = new Set(parts.filter((p) => p.vehicle_id && p.quantity > 0).map((p) => norm(p.code) || norm(p.name)));
    for (const p of parts.filter((x) => !x.vehicle_id && x.quantity > 1)) {
      const k = norm(p.code) || norm(p.name);
      if ((used.get(k) ?? 0) >= 2 && !onVan.has(k)) {
        const van = vans[0];
        out.push({ id: `tovan-${p.id}`, section: "Magazzino Officina & Furgone", severity: "bassa", title: `Utile sul furgone: ${p.name}`, detail: `usato in ${used.get(k)} lavori · ${p.quantity} pz in Officina, 0 sul furgone`, open: `/ricambio/${p.id}`,
          fix: { kind: "amount", label: "→ Furgone", initial: 1, preview: `Pezzi da spostare da Officina a ${van.name} (max ${p.quantity})`, run: async (v) => {
            if (v <= 0 || v > p.quantity) throw new Error(`Quantità tra 1 e ${p.quantity}`);
            await api.post(`/api/parts/${p.id}/transfer`, { to: van.id, quantity: v });
          } } });
      }
    }
  }
  // doppioni nello stesso magazzino
  const groups = new Map<string, typeof parts>();
  for (const p of parts) {
    const k = `${p.vehicle_id ?? ""}#${norm(p.code) || `N:${norm(p.name)}`}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const [keep, ...rest] = [...list].sort((a, b) => Number(!!b.purchase_price) - Number(!!a.purchase_price) || b.quantity - a.quantity);
    const total = r2(list.reduce((a, p) => a + p.quantity, 0));
    out.push({
      id: `dup-${keep.id}`, section: "Mezzi storici & Integrità", severity: "alta", title: `Schede doppie: ${keep.name}`,
      detail: `${keep.vehicle_id ? "Furgone" : "Officina"} · ${list.length} schede (${list.map((p) => `${p.quantity} pz`).join(" + ")})`, open: `/ricambio/${keep.id}`,
      fix: keep.vehicle_id ? undefined : { kind: "confirm", label: "Unisci schede", preview: `Tengo "${keep.name}" con ${total} pz ed elimino ${rest.length} doppione. La foto resta (è legata al codice/nome) e lo storico dei movimenti resta consultabile in Movimenti.`, run: async () => {
        await api.patch(`/api/parts/${keep.id}`, { quantity: total, supplier: keep.supplier || rest.find((r) => r.supplier)?.supplier || "", sale_price: keep.sale_price || rest.find((r) => r.sale_price)?.sale_price || 0 });
        for (const p of rest) await api.delete(`/api/parts/${p.id}`);
      } },
    });
  }

  // --- Mezzi storici: mezzi citati nei lavori ma assenti dall'archivio mezzi ---
  const known = new Set([...(await myTractors()).map((t) => norm(t.name)), ...(vehicles ?? []).map((v) => norm(v.name))]);
  const fromJobs = new Map<string, { name: string; plate: string; pump: string; count: number }>();
  for (const j of jobs ?? []) {
    const name = String(j.vehicle ?? "").trim();
    if (!name || known.has(norm(name))) continue;
    const r = fromJobs.get(norm(name)) ?? { name, plate: String(j.plate ?? ""), pump: String(j.pump_code ?? ""), count: 0 };
    r.count++;
    fromJobs.set(norm(name), r);
  }
  for (const [k, v] of fromJobs) {
    out.push({
      id: `veh-${k}`, section: "Mezzi storici & Integrità", severity: v.count > 1 ? "media" : "bassa", title: `Mezzo da riallineare: ${v.name}`, detail: `${v.count} lavori storici${v.plate ? ` · ${v.plate}` : ""} non collegati all'archivio mezzi`, open: "/mezzi-agricoli",
      fix: { kind: "confirm", label: "Riallinea mezzo", preview: `Creo la scheda mezzo "${v.name}"${v.plate ? ` (${v.plate})` : ""}${v.pump ? `, pompa ${v.pump}` : ""} nell'archivio mezzi: i ${v.count} lavori che la citano restano collegati per nome.`, run: async () => upsertTractor({ name: v.name, plate: v.plate, pump: v.pump, notes: `Riallineato da ${v.count} lavori storici` }) },
    });
  }
  for (const v of costs?.vehicles ?? []) {
    for (const it of (v.items as Rec[]) ?? []) {
      const ppl = Number(it.price_per_liter) || (Number(it.liters) ? Number(it.amount) / Number(it.liters) : 0);
      if (it.kind === "carburante" && ppl && (ppl < 0.8 || ppl > 3)) out.push({ id: `fuel-${it.id}`, section: "Anomalie dati", severity: "media", title: `${v.name}: prezzo al litro strano`, detail: `${String(it.date)} · ${eur(Number(it.amount))} per ${it.liters} L`, open: `/gasolio/${v.vehicle_id}` });
    }
  }
  const rank = { alta: 0, media: 1, bassa: 2 };
  return out.sort((a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || rank[a.severity] - rank[b.severity]);
}

// numero segnalazioni per il badge in Home (le "bassa" sono consigli e non contano)
export async function countIssues(): Promise<number> {
  return (await checkArchive()).filter((i) => i.severity !== "bassa").length;
}
