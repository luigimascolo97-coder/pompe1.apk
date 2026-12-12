// Archivio comparazioni: tabelle di corrispondenza (pompanti, iniettori, pompe…) con codici equivalenti, applicazioni e note tecniche.
// Archivio a sé sul telefono (chiave compare_tables_v1, inclusa nel backup JSON): non tocca lavori, magazzino né contabilità.
import { storage } from "@/src/utils/storage";

export const COMPARE_KEY = "compare_tables_v1";
export const COMPARE_CATEGORIES = ["Pompanti", "Iniettori", "Polverizzatori", "Pompe", "Valvole", "Altro"] as const;
export type CompareCategory = (typeof COMPARE_CATEGORIES)[number];

export interface CompareCard {
  id: string;
  category: CompareCategory;
  brand: string; // marca del codice principale
  code: string; // codice principale
  equivalents: string[]; // un equivalente per voce, es. "Delphi 9H5019"
  applications: string[]; // un'applicazione per voce, es. "Fiat 640 · motore 8035.04"
  notes: string;
  source: string; // documento/tabella di provenienza
  created_at: string;
  updated_at: string;
}
export type CompareDraft = Partial<CompareCard> & { code: string };

const compact = (v: string) => v.toUpperCase().replace(/[^A-Z0-9]/g, "");
const lines = (v: unknown): string[] => {
  const raw = Array.isArray(v) ? v.map((x) => String(x ?? "")) : String(v ?? "").split(/\n/);
  const out: string[] = [];
  for (const x of raw.map((l) => l.trim()).filter(Boolean)) if (!out.some((o) => compact(o) === compact(x))) out.push(x.slice(0, 200));
  return out.slice(0, 60);
};
const category = (v: unknown): CompareCategory => COMPARE_CATEGORIES.find((c) => c.toLowerCase() === String(v ?? "").trim().toLowerCase()) ?? "Altro";

export const listCompare = async () => ((await storage.getItem(COMPARE_KEY, null as never)) as CompareCard[] | null) ?? [];

// crea o aggiorna una scheda; una scheda nuova con lo stesso codice e la stessa marca di una esistente la completa (niente doppioni)
export async function saveCompare(draft: CompareDraft): Promise<CompareCard> {
  const code = String(draft.code ?? "").trim().toUpperCase();
  if (compact(code).length < 2) throw new Error("Scrivi il codice principale");
  const all = await listCompare();
  const now = new Date().toISOString();
  const brand = String(draft.brand ?? "").trim();
  const prev = draft.id ? all.find((c) => c.id === draft.id) : all.find((c) => compact(c.code) === compact(code) && (!brand || !c.brand || compact(c.brand) === compact(brand)));
  const merging = !!prev && !draft.id;
  const next: CompareCard = {
    id: prev?.id ?? `cmp_${Math.random().toString(36).slice(2, 10)}`,
    category: draft.category ? category(draft.category) : prev?.category ?? "Altro",
    brand: brand || prev?.brand || "",
    code,
    equivalents: lines([...(merging ? prev!.equivalents : []), ...lines(draft.equivalents)]),
    applications: lines([...(merging ? prev!.applications : []), ...lines(draft.applications)]),
    notes: merging ? [prev!.notes, String(draft.notes ?? "").trim()].filter((x, i, a) => x && a.indexOf(x) === i).join("\n").slice(0, 2000) : String(draft.notes ?? "").trim().slice(0, 2000),
    source: String(draft.source ?? "").trim().slice(0, 120) || (merging ? prev!.source : ""),
    created_at: prev?.created_at ?? now,
    updated_at: now,
  };
  if ((await storage.setItem(COMPARE_KEY, [next, ...all.filter((c) => c.id !== next.id)] as never)) === false) throw new Error("Memoria del telefono piena o non disponibile: scheda non salvata");
  return next;
}

export async function deleteCompare(id: string) {
  await storage.setItem(COMPARE_KEY, (await listCompare()).filter((c) => c.id !== id) as never);
}

const haystack = (c: CompareCard) => [c.category, c.brand, c.code, ...c.equivalents, ...c.applications, c.notes, c.source].join(" ");

// ricerca per codice (anche scritto con spazi, punti o trattini), marca, mezzo o parola delle note
export function searchCompare(all: CompareCard[], query: string, cat?: string): CompareCard[] {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  const whole = compact(query);
  return all.filter((c) => {
    if (cat && c.category !== cat) return false;
    if (!tokens.length) return true;
    const text = haystack(c).toLowerCase();
    const tight = compact(haystack(c));
    return (whole.length >= 3 && tight.includes(whole)) || tokens.every((t) => text.includes(t.toLowerCase()) || (compact(t).length >= 2 && tight.includes(compact(t))));
  });
}

// righe incollate da una tabella: "codice ; equivalenti (separati da virgola) ; applicazioni (separate da virgola) ; note"
export function parseTable(text: string, defaults: { category: CompareCategory; brand: string; source: string }): CompareDraft[] {
  const out: CompareDraft[] = [];
  for (const row of text.split(/\n/)) {
    const cols = row.split(/[;\t|]/).map((c) => c.trim());
    if (compact(cols[0] ?? "").length < 2) continue;
    const split = (v?: string) => (v ?? "").split(",").map((x) => x.trim()).filter(Boolean);
    out.push({ ...defaults, code: cols[0], equivalents: split(cols[1]), applications: split(cols[2]), notes: cols.slice(3).filter(Boolean).join(" · ") });
  }
  return out;
}

// estratto per Diesel AI: prima le schede che citano i codici/parole della domanda, poi le più recenti, entro il limite di caratteri
export async function compareForAi(query = "", maxChars = 20000) {
  const all = await listCompare();
  const tokens = [...new Set(query.split(/[\s,;:()?!"']+/).map(compact).filter((t) => t.length >= 3))];
  const scored = all
    .map((c) => {
      const tight = compact(haystack(c));
      return { c, score: tokens.reduce((a, t) => a + (tight.includes(t) ? (/\d/.test(t) ? 3 : 1) : 0), 0) };
    })
    .sort((a, b) => b.score - a.score || b.c.updated_at.localeCompare(a.c.updated_at));
  let used = 0;
  const schede: Record<string, unknown>[] = [];
  for (const { c } of scored) {
    const item = { categoria: c.category, marca: c.brand, codice: c.code, equivalenti: c.equivalents, applicazioni: c.applications, note: c.notes.slice(0, 600), fonte: c.source };
    used += JSON.stringify(item).length;
    if (used > maxChars) break;
    schede.push(item);
  }
  return { schede_totali: all.length, schede_riportate: schede.length, schede };
}
