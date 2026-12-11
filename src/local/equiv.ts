// Gruppi di prodotti equivalenti/intercambiabili (marche e codici diversi, es. filtro CAV Bosch / UFI / Delphi).
// Ogni membro è identificato dal codice normalizzato (o dall'id se senza codice): così vale anche per le copie sui furgoni.
import { storage } from "@/src/utils/storage";
import { db, type LPart } from "@/src/local/store";

export const EQUIV_KEY = "equiv_groups_v1";
export interface EquivGroup { id: string; name: string; members: string[]; created_at: string; updated_at: string }

const norm = (c?: string) => (c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
export const memberKey = (p: Pick<LPart, "id" | "code">) => (norm(p.code) ? `c:${norm(p.code)}` : `i:${p.id}`);

export const listGroups = async () => ((await storage.getItem(EQUIV_KEY, null as never)) as EquivGroup[] | null) ?? [];

export async function saveGroup(g: { id?: string; name: string; members: string[] }) {
  const members = [...new Set(g.members)];
  if (members.length < 2) throw new Error("Scegli almeno 2 articoli da collegare");
  const all = await listGroups();
  const now = new Date().toISOString();
  // un articolo sta in un solo gruppo: lo tolgo dagli altri
  const others = all.filter((x) => x.id !== g.id).map((x) => ({ ...x, members: x.members.filter((m) => !members.includes(m)), updated_at: now }));
  const prev = all.find((x) => x.id === g.id);
  const next: EquivGroup = { id: g.id ?? `eq_${Math.random().toString(36).slice(2, 10)}`, name: g.name.trim(), members, created_at: prev?.created_at ?? now, updated_at: now };
  await storage.setItem(EQUIV_KEY, [next, ...others.filter((x) => x.members.length >= 2)] as never);
  return next;
}

export async function deleteGroup(id: string) {
  await storage.setItem(EQUIV_KEY, (await listGroups()).filter((g) => g.id !== id) as never);
}

// articoli collegati a quello indicato (in Officina e su tutti i furgoni)
export async function linkedParts(part: Pick<LPart, "id" | "code">) {
  const key = memberKey(part);
  const g = (await listGroups()).find((x) => x.members.includes(key));
  if (!g) return { group: null, parts: [] as LPart[] };
  const d = await db();
  const parts = d.parts.filter((p) => !p.deleted_at && p.id !== part.id && memberKey(p) !== key && g.members.includes(memberKey(p)));
  return { group: g, parts, vans: d.vans };
}

const ncode = (c?: string) => (c ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// equivalenti DISPONIBILI (giacenza > 0) per un pezzo finito: gruppo collegato + articoli che condividono un codice
export async function availableEquivalents(part: Pick<LPart, "id" | "code" | "alt_codes">, parts?: LPart[], groups?: EquivGroup[]) {
  const all = parts ?? (await db()).parts.filter((p) => !p.deleted_at);
  const gs = groups ?? (await listGroups());
  const key = memberKey(part);
  const g = gs.find((x) => x.members.includes(key));
  const mine = new Set([part.code, ...(part.alt_codes ?? []).map((a) => a.code)].map(ncode).filter(Boolean));
  return all.filter((p) => {
    if (p.id === part.id || p.quantity <= 0 || memberKey(p) === key) return false;
    if (g?.members.includes(memberKey(p))) return true;
    return [p.code, ...(p.alt_codes ?? []).map((a) => a.code)].some((c) => mine.has(ncode(c)));
  });
}

export interface EquivSuggestion { name: string; members: string[]; reason: string }

// Diesel AI propone gruppi di equivalenti (marche/codici diversi): l'utente li collega con un tocco
export async function suggestGroups(signal?: AbortSignal): Promise<EquivSuggestion[]> {
  const { geminiGenerate } = await import("@/src/lib/gemini");
  const parts = (await db()).parts.filter((p) => !p.deleted_at);
  const groups = await listGroups();
  const grouped = new Set(groups.flatMap((g) => g.members));
  const catalog = new Map<string, LPart>();
  for (const p of parts) {
    const k = memberKey(p);
    if (!catalog.has(k) || (!p.vehicle_id && catalog.get(k)!.vehicle_id)) catalog.set(k, p);
  }
  const items = [...catalog.entries()].slice(0, 600).map(([k, p], i) => ({ n: i, nome: p.name, codice: p.code, altri: (p.alt_codes ?? []).map((a) => a.code).join(","), marca: p.supplier, cat: p.category, k }));
  if (items.length < 2) return [];
  const prompt = `Elenco articoli del magazzino di un'officina diesel (JSON). Trova gruppi di articoli EQUIVALENTI/INTERCAMBIABILI di marche o codici diversi (es. stesso filtro gasolio CAV di Bosch, UFI, Delphi; stessa candeletta; stesso polverizzatore). Solo gruppi di cui sei ragionevolmente sicuro (incroci codici noti o descrizione chiaramente uguale). Rispondi SOLO con JSON: {"gruppi":[{"nome":"","articoli":[n,n],"motivo":""}]}\n${JSON.stringify(items.map(({ k: _k, ...x }) => x))}`;
  const txt = await geminiGenerate([{ role: "user", parts: [{ text: prompt }] }], "Sei un esperto di ricambi diesel. Rispondi solo con JSON valido.", signal);
  const json = txt.slice(txt.indexOf("{"), txt.lastIndexOf("}") + 1);
  let data: { gruppi?: { nome?: string; articoli?: number[]; motivo?: string }[] } = {};
  try {
    data = JSON.parse(json);
  } catch {
    throw new Error("Diesel AI non ha dato una risposta leggibile, riprova");
  }
  const out: EquivSuggestion[] = [];
  for (const g of data.gruppi ?? []) {
    const members = [...new Set((g.articoli ?? []).map((n) => items[n]?.k).filter((k): k is string => !!k))];
    // già tutti nello stesso gruppo: niente da proporre
    if (members.length < 2 || members.every((m) => grouped.has(m) && groups.some((x) => members.every((y) => x.members.includes(y))))) continue;
    out.push({ name: String(g.nome ?? "").slice(0, 60), members, reason: String(g.motivo ?? "").slice(0, 200) });
  }
  return out;
}
