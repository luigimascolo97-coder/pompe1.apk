// Entrate e uscite dell'officina: categorie standard, regole sui fornitori reali e flusso unificato
// (fatture emesse = entrate; spese / fatture ricevute + costi flotta = uscite). Tutto dai dati del telefono.
import { api } from "@/src/lib/api";

export const CATEGORIES = [
  "Ricambi & Ferramenta",
  "Utenze - Energia Elettrica",
  "Utenze - Telefono e Internet",
  "Commercialista / Consulenze",
  "Flotta / Carburante",
  "Altre Spese Officina",
] as const;
export type Category = (typeof CATEGORIES)[number];

// bollette, utenze e consulenze: mai articoli di magazzino
export const NO_WAREHOUSE: Category[] = ["Utenze - Energia Elettrica", "Utenze - Telefono e Internet", "Commercialista / Consulenze"];

const RULES: [RegExp, Category][] = [
  [/recharge|enel|energia|elettric|\bluce\b|edison|a2a|hera|iren|acea|sorgenia|servizio elettrico/i, "Utenze - Energia Elettrica"],
  [/convergenza|telecom|\btim\b|vodafone|wind|fastweb|iliad|tiscali|eolo|internet|telefon/i, "Utenze - Telefono e Internet"],
  [/aquino|commercialist|consulen|studio (associato|tributario)|dott\.?\s|caf\b|paghe/i, "Commercialista / Consulenze"],
  [/carburant|gasolio|benzin|\beni\b|\bq8\b|tamoil|esso|\bip\b|api\s|autostrad|telepass|gommist|carrozz/i, "Flotta / Carburante"],
  [/ricamb|ferrament|bosch|delphi|denso|diesel|iniezion|utensil|bulloner|cuscinett|guarnizion|filtr|oleodinam|idraulic/i, "Ricambi & Ferramenta"],
];

// righe tipiche di bolletta / onorario (servono a riconoscere un documento finito per errore in magazzino)
export const UTILITY_LINE = /materia energia|trasporto e gestione|oneri di sistema|accise|quota fissa|quota potenza|spesa per la vendita|canone|onorari|competenze professionali|cassa previdenza|traffico|abbonamento/i;

export function classify(party: string, lines: { name?: string; code?: string }[] = []): Category {
  for (const [re, cat] of RULES) if (re.test(party)) return cat;
  const text = lines.map((l) => l.name ?? "").join(" ");
  if (UTILITY_LINE.test(text)) return /onorari|competenze|previdenza/i.test(text) ? "Commercialista / Consulenze" : /traffico|abbonamento/i.test(text) ? "Utenze - Telefono e Internet" : "Utenze - Energia Elettrica";
  if (lines.some((l) => (l.code ?? "").trim())) return "Ricambi & Ferramenta";
  return "Altre Spese Officina";
}

// categorie libere delle versioni precedenti → categoria standard (senza modificare i dati salvati)
export function normCategory(cat: string, supplier = ""): Category {
  if ((CATEGORIES as readonly string[]).includes(cat)) return cat as Category;
  if (/corrente|energia|luce/i.test(cat)) return "Utenze - Energia Elettrica";
  if (/internet|telefon/i.test(cat)) return "Utenze - Telefono e Internet";
  if (/commercialist|consulen/i.test(cat)) return "Commercialista / Consulenze";
  if (/fornitor|ricamb|ferrament/i.test(cat)) return supplier ? classifyKeepParts(supplier) : "Ricambi & Ferramenta";
  if (/carbur|gasolio|flotta|mezz/i.test(cat)) return "Flotta / Carburante";
  return supplier ? classify(supplier) : "Altre Spese Officina";
}
const classifyKeepParts = (s: string) => {
  const c = classify(s);
  return c === "Altre Spese Officina" ? "Ricambi & Ferramenta" : c;
};

export const normKey = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const docKey = (number: string, date: string, party: string) => `${normKey(number)}|${String(date).slice(0, 10)}|${normKey(party).slice(0, 30)}`;

export type Period = "mese" | "trimestre" | "anno" | "tutto";
export const PERIOD_LABELS: Record<Period, string> = { mese: "Questo mese", trimestre: "Trimestre", anno: "Anno intero", tutto: "Tutto lo storico" };

export function periodStart(p: Period): string {
  const d = new Date();
  if (p === "mese") return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  if (p === "trimestre") return `${d.getFullYear()}-${String(Math.floor(d.getMonth() / 3) * 3 + 1).padStart(2, "0")}-01`;
  if (p === "anno") return `${d.getFullYear()}-01-01`;
  return "0000-01-01";
}

export interface Flow {
  id: string;
  kind: "in" | "out";
  source: "invoice" | "expense" | "fleet";
  date: string;
  due: string;
  title: string;
  party: string;
  category: Category | "Fatture emesse";
  amount: number;
  vat: number;
  done: boolean; // pagata / incassata
  raw: Record<string, unknown>;
}

type Rec = Record<string, unknown>;
const n = (v: unknown) => Number(v) || 0;

export async function loadFlows(): Promise<{ flows: Flow[]; unbilled: { count: number; total: number } }> {
  const year = new Date().getFullYear();
  const [inv, exp, jobs, ...costs] = await Promise.all([
    api.get<Rec[]>("/api/invoices").catch(() => [] as Rec[]),
    api.get<{ items: Rec[] }>("/api/expenses").catch(() => ({ items: [] as Rec[] })),
    api.get<Rec[]>("/api/jobs").catch(() => [] as Rec[]),
    ...[0, 1, 2, 3].map((k) => api.get<{ vehicles: Rec[] }>(`/api/vehicles/costs?year=${year - k}`).catch(() => ({ vehicles: [] as Rec[] }))),
  ]);
  const flows: Flow[] = [];
  for (const i of inv ?? []) {
    flows.push({
      id: `i-${i.id}`, kind: "in", source: "invoice", date: String(i.issue_date ?? ""), due: String(i.due_date ?? ""), title: `Fattura ${i.number ?? ""}`.trim(),
      party: String(i.customer_name ?? ""), category: "Fatture emesse", amount: n(i.amount), vat: n(i.vat), done: i.status === "pagata" || n(i.paid_amount) >= n(i.amount) - 0.005, raw: i,
    });
  }
  for (const e of exp?.items ?? []) {
    flows.push({
      id: `e-${e.id}`, kind: "out", source: "expense", date: String(e.doc_date || e.due_date || ""), due: String(e.due_date ?? ""), title: String(e.title || e.category || "Spesa"),
      party: String(e.supplier ?? ""), category: normCategory(String(e.category ?? ""), String(e.supplier ?? "")), amount: n(e.amount), vat: n(e.vat), done: !!e.paid, raw: e,
    });
  }
  const seen = new Set<string>();
  for (const c of costs) {
    for (const v of c?.vehicles ?? []) {
      for (const it of (v.items as Rec[]) ?? []) {
        const id = `f-${it.id}`;
        if (seen.has(id)) continue;
        seen.add(id);
        flows.push({
          id, kind: "out", source: "fleet", date: String(it.date ?? ""), due: String(it.date ?? ""), title: `${it.kind === "carburante" ? "Gasolio" : String(it.kind ?? "Costo")} · ${v.name}`,
          party: String(it.supplier ?? v.name ?? ""), category: "Flotta / Carburante", amount: n(it.amount), vat: 0, done: true, raw: { ...it, vehicle_name: v.name },
        });
      }
    }
  }
  const unb = (jobs ?? []).filter((j) => ["completato", "consegnato"].includes(String(j.status)) && !j.invoice_id && n(j.price) > 0);
  return { flows: flows.sort((a, b) => b.date.localeCompare(a.date)), unbilled: { count: unb.length, total: unb.reduce((a, j) => a + n(j.price), 0) } };
}

// un tocco: Da pagare <-> Pagata, Da incassare <-> Incassata
export async function toggleFlow(f: Flow) {
  if (f.source === "expense") {
    if (f.done) await api.patch(`/api/expenses/${f.raw.id}`, { paid: false });
    else await api.post(`/api/expenses/${f.raw.id}/pay`, {});
  } else if (f.source === "invoice") {
    if (f.done) await api.patch(`/api/invoices/${f.raw.id}`, { status: "in_attesa", paid_amount: 0 });
    else {
      const rest = Math.round((n(f.raw.amount) - n(f.raw.paid_amount)) * 100) / 100;
      await api.post(`/api/invoices/${f.raw.id}/payments`, { amount: rest, method: "bonifico", note: "Segnata incassata" });
    }
  }
}

export function totals(list: Flow[]) {
  const sum = (xs: Flow[]) => xs.reduce((a, f) => a + f.amount, 0);
  const ins = list.filter((f) => f.kind === "in");
  const outs = list.filter((f) => f.kind === "out");
  const byCat = new Map<string, number>();
  for (const f of outs) byCat.set(f.category, (byCat.get(f.category) ?? 0) + f.amount);
  const outTot = sum(outs);
  return {
    inTot: sum(ins), inDone: sum(ins.filter((f) => f.done)), inOpen: sum(ins.filter((f) => !f.done)),
    outTot, outDone: sum(outs.filter((f) => f.done)), outOpen: sum(outs.filter((f) => !f.done)),
    margin: sum(ins) - outTot,
    vatIn: ins.reduce((a, f) => a + f.vat, 0), vatOut: outs.reduce((a, f) => a + f.vat, 0),
    cats: [...byCat.entries()].map(([cat, amount]) => ({ cat, amount, pct: outTot ? Math.round((amount / outTot) * 100) : 0 })).sort((a, b) => b.amount - a.amount),
  };
}
