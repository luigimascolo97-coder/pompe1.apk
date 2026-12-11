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
