// Anno attivo dell'app (Home, menu laterale, Piano spese): parte sempre dall'anno dell'orologio del telefono.
// L'elenco degli anni è calcolato dai dati dell'archivio: nessun limite fisso, nessun aggiornamento dell'app richiesto.
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { api } from "@/src/lib/api";
import { lab, useLab } from "@/src/lib/lab";
import { loadFlows } from "@/src/lib/finance";
import type { Job, Vehicle } from "@/src/lib/types";

const FIRST_YEAR = 2025; // primo anno di lavoro dell'officina: l'elenco parte al più tardi da qui
let active = new Date().getFullYear();
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export const getYear = () => active;
export function setYear(y: number) {
  if (y === active) return;
  active = y;
  listeners.forEach((l) => l());
}
export function useYear() {
  const l = useLab();
  const y = useSyncExternalStore(subscribe, getYear, getYear);
  return l.yearAuto ? y : Number(l.yearLock) || y; // anno bloccato dal Lab
}

export const yearOf = (d: unknown) => Number(String(d ?? "").slice(0, 4)) || 0;

// dal più vecchio anno in archivio (al più tardi 2025) fino ad almeno l'anno prossimo, più gli anni futuri già presenti
export function yearRange(found: number[], selected?: number): number[] {
  const now = new Date().getFullYear();
  const ok = found.filter((y) => y >= 2000 && y <= now + 30);
  const from = Math.min(FIRST_YEAR, now, ...ok);
  const to = Math.max(now + (lab<number>("yearExtra") || 1), selected ?? 0, ...ok);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

type Rec = Record<string, unknown>;
export function useYears(): number[] {
  const selected = useYear();
  const jobsQ = useQuery({ queryKey: ["jobs"], queryFn: () => api.get<Job[]>("/api/jobs") });
  const flowsQ = useQuery({ queryKey: ["flows"], queryFn: loadFlows });
  const cashQ = useQuery({ queryKey: ["cash"], queryFn: () => api.get<{ moves: Rec[]; reminders: Rec[] }>("/api/cash") });
  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const found = [
    ...(jobsQ.data ?? []).flatMap((j) => [yearOf(j.scheduled_date), yearOf(j.created_at)]),
    ...(flowsQ.data?.flows ?? []).flatMap((f) => [yearOf(f.date), yearOf(f.due)]), // fatture, spese e scadenze del piano spese
    ...(cashQ.data?.moves ?? []).map((m) => yearOf(m.date)),
    ...(cashQ.data?.reminders ?? []).map((r) => yearOf(r.due_date)),
    ...((vehiclesQ.data ?? []) as unknown as Rec[]).flatMap((v) => [yearOf(v.bollo_expiry), yearOf(v.revisione_expiry), yearOf(v.insurance_expiry)]),
  ];
  return yearRange(found, selected);
}
