// Lavoro sul campo (furgone): intervento in corso e lista "Da rimettere nel furgone", salvati sul telefono.

import { storage } from "@/src/utils/storage";

export interface FieldPart {
  part_id: string;
  name: string;
  code: string;
  quantity: number;
  unit_price?: number; // prezzo di vendita al momento della scelta (per la previsione)
}

export interface FieldDraft {
  started_at: string;
  job_id?: string; // intervento ripreso da "In sospeso"
  customer_id?: string;
  customer_name: string;
  customer_kind?: "piva" | "privato"; // per il cliente nuovo creato alla chiusura
  customer_vat?: string;
  vehicle: string;
  price: string;
  notes: string;
  parts: FieldPart[]; // pezzi presi dal furgone in questo intervento (non ancora registrati)
  photos?: string[]; // foto dell'intervento salvate sul telefono
  labor_items?: { id: string; price: string }[]; // lavorazioni scelte (anche più di una) con il prezzo di questo intervento
  labor_type?: string | null; // vecchie bozze: una sola lavorazione
  labor?: string;
}

export interface RestockItem {
  part_id: string;
  code: string;
  name: string;
  quantity: number;
  jobs: string[];
}

const DRAFT = "field_draft_v1";
const RESTOCK = "field_restock_v1";

export const newDraft = (): FieldDraft => ({ started_at: new Date().toISOString(), customer_name: "", vehicle: "", price: "", notes: "", parts: [] });

export async function getDraft(): Promise<FieldDraft | null> {
  return ((await storage.getItem(DRAFT, null as never)) as FieldDraft | null) ?? null;
}
export async function saveDraft(d: FieldDraft | null): Promise<void> {
  if (d) await storage.setItem(DRAFT, d as never);
  else await storage.removeItem(DRAFT);
}

export async function getRestock(): Promise<RestockItem[]> {
  return ((await storage.getItem(RESTOCK, null as never)) as RestockItem[] | null) ?? [];
}
async function setRestock(list: RestockItem[]) {
  await storage.setItem(RESTOCK, list as never);
}

// ogni pezzo preso dal furgone va rimesso: si somma per articolo
export async function addRestock(parts: FieldPart[], jobLabel: string): Promise<void> {
  const list = await getRestock();
  for (const p of parts) {
    const hit = list.find((r) => r.part_id === p.part_id);
    if (hit) {
      hit.quantity = Math.round((hit.quantity + p.quantity) * 100) / 100;
      if (!hit.jobs.includes(jobLabel)) hit.jobs.push(jobLabel);
    } else list.push({ part_id: p.part_id, code: p.code, name: p.name, quantity: p.quantity, jobs: [jobLabel] });
  }
  await setRestock(list);
}

export async function removeRestock(partId: string): Promise<void> {
  await setRestock((await getRestock()).filter((r) => r.part_id !== partId));
}
