// Memoria "Guasti & Soluzioni" sul telefono: difetto, codici centralina/ECU, soluzione e mezzo di ogni lavoro.
// Si aggiorna da sola dai lavori salvati (anche uniti da altri dispositivi) e resta anche se un lavoro viene eliminato.
import { storage } from "@/src/utils/storage";

const KEY = "fault_memory_v1";
type Rec = Record<string, unknown>;

export interface FaultCase {
  job_id: string;
  customer_name: string;
  vehicle: string;
  plate: string;
  pump_code: string;
  fault: string;
  error_codes: string[];
  solution: string;
  description: string;
  date: string;
}

const toCase = (j: Rec): FaultCase => ({
  job_id: String(j.id ?? j.job_id ?? ""), customer_name: String(j.customer_name ?? ""), vehicle: String(j.vehicle ?? ""), plate: String(j.plate ?? ""),
  pump_code: String(j.pump_code ?? ""), fault: String(j.fault ?? ""), error_codes: Array.isArray(j.error_codes) ? (j.error_codes as string[]) : [],
  solution: String(j.solution ?? ""), description: String(j.description ?? ""), date: String(j.updated_at ?? j.created_at ?? j.date ?? "").slice(0, 10),
});
const useful = (c: FaultCase) => !!(c.fault.trim() || c.solution.trim() || c.error_codes.length);

// unisce lavori in cache (ed eventuali risultati del server) nella memoria persistente
export async function syncFaultMemory(extra: Rec[] = []): Promise<FaultCase[]> {
  const mem = ((await storage.getItem(KEY, null as never)) as FaultCase[] | null) ?? [];
  const jobs = ((await storage.getItem("cache:/api/jobs", null as never)) as Rec[] | null) ?? [];
  const m = new Map(mem.map((c) => [c.job_id, c]));
  for (const j of [...jobs, ...extra]) {
    const c = toCase(j);
    if (c.job_id && useful(c)) m.set(c.job_id, c);
  }
  const out = [...m.values()].sort((a, b) => b.date.localeCompare(a.date));
  await storage.setItem(KEY, out as never);
  return out;
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

// stessa forma di /api/faults: filtro per targa/mezzo, testo libero (difetto, codice ECU, pompa…), escludendo il lavoro aperto
export async function findFaultsLocal(plate = "", search = "", exclude = ""): Promise<FaultCase[]> {
  const all = await syncFaultMemory();
  const p = norm(plate);
  const words = search.toLowerCase().split(/\s+/).filter((w) => w.length >= 2);
  return all
    .filter((c) => c.job_id !== exclude)
    .filter((c) => !p || norm(c.plate) === p || norm(c.vehicle).includes(p))
    .filter((c) => {
      if (!words.length) return true;
      const hay = [c.vehicle, c.plate, c.pump_code, c.fault, c.solution, c.description, ...c.error_codes].join(" ").toLowerCase();
      return words.every((w) => hay.includes(w));
    })
    .slice(0, 200);
}
