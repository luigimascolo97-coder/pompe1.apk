// HTTP client: base URL da EXPO_PUBLIC_BACKEND_URL, token JWT nello storage sicuro.

import { storage } from "@/src/utils/storage";
import * as L from "@/src/local/warehouse";
import { localEnabled } from "@/src/local/store";
import * as O from "@/src/local/outbox";
import { findFaultsLocal, syncFaultMemory } from "@/src/local/faults";
import { addRenewalLocal, deleteVehicleLocal, pendingVehiclePatch, rememberServerVehicle, saveVehicleLocal, serviceDoneLocal, viewVehicle, withLocalVehicles } from "@/src/local/fleet";
import { queryClient } from "@/src/query-client";
import { cashAfterServer, calsWithServer, handleOffline, isOfflineRoute, OfflineError, wasteWithServer } from "@/src/local/offline-calc";

const API = process.env.EXPO_PUBLIC_BACKEND_URL;

const TOKEN_KEY = "auth_token";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

type Unauthorized = () => void;
let onUnauthorized: Unauthorized | null = null;
export function setOnUnauthorized(fn: Unauthorized) {
  onUnauthorized = fn;
}

export async function getToken(): Promise<string | null> {
  // accesso con email (se fatto in passato) oppure la chiave fissa dell'app privata
  return (await storage.secureGet(TOKEN_KEY, null)) ?? process.env.EXPO_PUBLIC_APP_ACCESS_KEY ?? null;
}

let currentUser: { name?: string; email?: string } | null = null;

async function localFirst<T>(path: string, init: RequestInit): Promise<{ hit: boolean; value?: T }> {
  if (!(await localEnabled())) return { hit: false };
  const method = (init.method ?? "GET").toUpperCase();
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
  try {
    // ricambi nei lavori: i lavori sono sul server, la giacenza sul telefono
    const jp = path.match(/^\/api\/jobs\/([^/]+)\/parts(?:\/([^/?]+))?$/);
    if (jp && method === "POST" && !jp[2]) {
      const job = await serverRequest<Record<string, unknown> & { id: string }>(`/api/jobs/${jp[1]}`, {});
      const local = await L.localJobPart(job, String(body?.part_id), Number(body?.quantity), currentUser);
      try {
        return { hit: true, value: await serverRequest<T>(path, { ...init, body: JSON.stringify({ ...body, local }) }) };
      } catch (e) {
        await L.localJobPartReturn(job, { part_id: String(body?.part_id), quantity: Number(body?.quantity) }, currentUser);
        throw e;
      }
    }
    if (jp && method === "DELETE" && jp[2]) {
      const job = await serverRequest<Record<string, unknown> & { id: string; parts?: { id: string; part_id: string; quantity: number; local?: boolean }[] }>(`/api/jobs/${jp[1]}`, {});
      const line = job.parts?.find((l) => l.id === jp[2]);
      const value = await serverRequest<T>(path, init);
      if (line?.local) await L.localJobPartReturn(job, line, currentUser);
      return { hit: true, value };
    }
    const jd = path.match(/^\/api\/jobs\/([^/?]+)$/);
    if (jd && method === "DELETE") {
      const job = await serverRequest<Record<string, unknown> & { id: string; invoice_id?: string; parts?: { part_id: string; quantity: number; local?: boolean }[] }>(path, {});
      const value = await serverRequest<T>(path, init);
      if (!job.invoice_id) for (const l of job.parts ?? []) if (l.local) await L.localJobPartReturn(job, l, currentUser);
      return { hit: true, value };
    }
    const value = await L.handleLocal(method, path, body, currentUser);
    return value === undefined ? { hit: false } : { hit: true, value: value as T };
  } catch (e) {
    if (e instanceof L.LocalError) throw new ApiError(e.message, e.status);
    throw e;
  }
}

// true se l'ultimo /api/auth/me è arrivato dalla copia del telefono (server non raggiungibile)
export let servedFromCache = false;

async function request<T>(rawPath: string, rawInit: RequestInit = {}): Promise<T> {
  const method = (rawInit.method ?? "GET").toUpperCase();
  const r = await O.resolveRequest(rawPath, rawInit.body ? String(rawInit.body) : undefined);
  const path = r.path;
  const init: RequestInit = { ...rawInit, body: r.bodyText };
  const queueable = O.canQueue(method, path);
  const bodyObj = () => (init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null);
  // memoria Guasti & Soluzioni: sempre dal telefono (unita ai risultati del server quando risponde)
  if (method === "GET" && path.startsWith("/api/faults")) {
    const q = new URLSearchParams(path.split("?")[1] ?? "");
    if (API) {
      try {
        const remote = await requestNow<Record<string, unknown>[]>(path, init, method);
        await syncFaultMemory(remote);
      } catch {
        // offline: solo memoria locale
      }
    }
    return (await findFaultsLocal(q.get("plate") ?? "", q.get("search") ?? "", q.get("exclude") ?? "")) as T;
  }
  // cassa e portafogli, olio e filtri, economia, piano spese, tarature: dal server se risponde, altrimenti calcolati e salvati sul telefono (nessun avviso)
  if (isOfflineRoute(path)) {
    const isCalWrite = path.startsWith("/api/calibrations") && method !== "GET" && method !== "DELETE";
    if (API && !isCalWrite && !/\/(wl|cal|cl|cr)_/.test(path)) {
      try {
        const v = await requestNow<unknown>(path, init, method);
        if (path.startsWith("/api/cash")) return (await cashAfterServer(path, v)) as T;
        if (path.startsWith("/api/waste") && v && typeof v === "object") return (await wasteWithServer(v as Record<string, unknown>)) as T;
        if (method === "GET" && /^\/api\/calibrations(\?|$)/.test(path) && Array.isArray(v)) return (await calsWithServer(v as Record<string, unknown>[])) as T;
        return v as T;
      } catch (e) {
        if (!(unreachable(e) || (e instanceof ApiError && (e.status === 404 || (e.status === 409 && path === "/api/cash/rebalance"))))) throw e;
      }
    }
    try {
      return (await handleOffline(method, path, bodyObj(), currentUser)) as T;
    } catch (e) {
      if (e instanceof OfflineError) throw new ApiError(e.message, 400);
      throw e;
    }
  }
  // flotta: ogni modifica (dati, targa, km, tagliando, rinnovi, scadenze) è sempre possibile; senza server resta sul telefono e non viene più sovrascritta
  const vm = path.match(/^\/api\/vehicles(?:\/([^/?]+))?(?:\/(service|renewals))?$/);
  if (vm && vm[1] !== "costs") {
    const vid = vm[1];
    const sub = vm[2];
    const useServer = !!API && !vid?.startsWith("veh_");
    const soft = (e: unknown) => unreachable(e) || (e instanceof ApiError && e.status === 404);
    // modifiche fatte sul telefono mentre il server non rispondeva: le riallineo prima di ogni altra operazione
    const pushEdits = async (): Promise<boolean> => {
      const pending = vid ? await pendingVehiclePatch(vid) : null;
      if (!pending) return true;
      try {
        const r = await serverRequest<Record<string, unknown>>(`/api/vehicles/${vid}`, { method: "PATCH", body: JSON.stringify(pending) });
        await saveVehicleLocal(vid!, r, true);
        return true;
      } catch {
        return false;
      }
    };
    if (method === "GET" && !vid) {
      let base: Record<string, unknown>[];
      try {
        base = await requestNow<Record<string, unknown>[]>(path, init, method);
      } catch {
        base = (await L.localVans()) as unknown as Record<string, unknown>[];
      }
      return (await withLocalVehicles(Array.isArray(base) ? base : [])) as T;
    }
    if (method === "GET" && vid && !sub) {
      let server: Record<string, unknown> | null = null;
      let err: unknown = null;
      if (useServer) {
        try {
          await pushEdits();
          server = await serverRequest<Record<string, unknown>>(path, init);
          await rememberServerVehicle(server);
        } catch (e) {
          err = e;
        }
      }
      const v = await viewVehicle(vid, server);
      if (v) return v as T;
      throw err && !unreachable(err) ? err : new ApiError("Veicolo non trovato", 404);
    }
    if ((method === "POST" && (!vid || sub)) || (method === "PATCH" && vid && !sub)) {
      const body = bodyObj() ?? {};
      if (useServer && (await pushEdits())) {
        try {
          const r = await requestNow<Record<string, unknown>>(path, init, method);
          if (r?.id) return (await saveVehicleLocal(String(r.id), { ...r, ...(body.vehicle_type ? { vehicle_type: body.vehicle_type } : {}) }, true)) as T;
          return r as T;
        } catch (e) {
          if (!soft(e)) throw e;
        }
      }
      try {
        if (sub === "service") return (await serviceDoneLocal(vid!, Number(body.km))) as T;
        if (sub === "renewals") return (await addRenewalLocal(vid!, body)) as T;
        return (await saveVehicleLocal(vid ?? null, body)) as T;
      } catch (e) {
        throw new ApiError(e instanceof Error ? e.message : "Errore di salvataggio", 400);
      }
    }
    if (method === "DELETE" && vid && !sub) {
      if (useServer) {
        try {
          await requestNow<unknown>(path, init, method);
        } catch (e) {
          if (!soft(e)) throw e;
        }
      }
      try {
        return (await deleteVehicleLocal(vid)) as T;
      } catch (e) {
        throw new ApiError(e instanceof Error ? e.message : "Errore", 400);
      }
    }
  }
  // nessun server configurato: lavori, clienti, fatture e spese vivono solo sul telefono (salvataggio definitivo, niente coda)
  if (queueable && !API && !path.startsWith("/api/cash/")) {
    if (path.startsWith("/api/vehicles/")) {
      const local = await localFirst<T>(path, init);
      if (local.hit) return local.value as T;
    }
    return (await O.enqueue(method, path, bodyObj(), currentUser, true)) as T;
  }
  // record arrivato da un altro dispositivo (unione JSON) e assente sul server: modifiche ed eliminazioni restano sul telefono
  const own = !queueable ? null : path.match(/^(\/api\/(?:jobs|customers|invoices|expenses)\/[^/?]+)(?:\/(?:parts|payments|pay)(?:\/[^/?]+)?)?$/);
  if (own && (method !== "POST" || /\/(parts|payments|pay)$/.test(path))) {
    const c = (await storage.getItem(`cache:${own[1]}`, null as never)) as Record<string, unknown> | null;
    if (c?._merged && !c.pending) {
      try {
        return await requestNow<T>(path, init, method);
      } catch (e) {
        if (e instanceof ApiError && (e.status === 404 || e.status === 400 || unreachable(e))) return (await O.enqueue(method, path, bodyObj(), currentUser, true)) as T;
        throw e;
      }
    }
  }
  // lavori e clienti: se c'è già una coda (o un id provvisorio) la modifica si accoda per non cambiare l'ordine
  if (queueable && (await O.mustQueue(path, String(init.body ?? "")))) {
    const value = await O.enqueue(method, path, bodyObj(), currentUser);
    void O.flush().catch(() => {});
    return value as T;
  }
  // prima di leggere, provo a inviare quello che aspetta
  if (method === "GET" && (await O.hasPending())) await O.flush().catch(() => 0);
  try {
    return await requestNow<T>(path, init, method);
  } catch (e) {
    if (queueable && unreachable(e)) return (await O.enqueue(method, path, bodyObj(), currentUser)) as T;
    throw e;
  }
}

const MERGED_LISTS = ["/api/jobs", "/api/customers", "/api/invoices", "/api/vehicles"];
const ts = (x: Record<string, unknown> | undefined) => {
  const t = Date.parse(String(x?.updated_at ?? x?.created_at ?? ""));
  return isNaN(t) ? 0 : t;
};
// unisce la lista del server con i record uniti da file: quelli assenti sul server o più recenti restano
async function keepMerged(path: string, server: Record<string, unknown>[]) {
  const cached = ((await storage.getItem(`cache:${path}`, null as never)) as Record<string, unknown>[] | null) ?? [];
  const merged = cached.filter((c) => c._merged);
  if (!merged.length) return server;
  const byId = new Map(server.map((s) => [String(s.id), s]));
  for (const m of merged) {
    const s = byId.get(String(m.id));
    if (!s || ts(m) > ts(s)) byId.set(String(m.id), m);
  }
  return [...byId.values()];
}

async function lowStockOverlay() {
  return (await localEnabled()) ? L.localLowStock() : {};
}

// server assente, spento o non configurato (senza chiave / errori del server): si lavora con i dati del telefono
const unreachable = (e: unknown) => e instanceof ApiError && (e.status === 0 || e.status === 401 || e.status >= 500);

async function requestNow<T>(path: string, init: RequestInit, method: string): Promise<T> {
  const local = await localFirst<T>(path, init);
  if (local.hit) return local.value as T;
  try {
    const value = await serverRequest<T>(path, init);
    if (path === "/api/auth/me") {
      currentUser = value as never;
      servedFromCache = false;
    }
    // copia per l'uso senza rete (non le ricerche né la copia del magazzino)
    if (method === "GET" && !/[?&]search=./.test(path) && !path.startsWith("/api/offline/") && !path.startsWith("/api/export/")) {
      // record arrivati da un altro dispositivo (unione JSON): restano anche quando il server risponde
      if (MERGED_LISTS.includes(path) && Array.isArray(value)) {
        const kept = await keepMerged(path, value as Record<string, unknown>[]);
        storage.setItem(`cache:${path}`, kept as never).catch(() => {});
        O.rememberCache(path).catch(() => {});
        return kept as T;
      }
      // scheda singola (lavoro/cliente) unita da file e più recente di quella del server: tengo quella
      if (/^\/api\/(jobs|customers|invoices|expenses)\/[^/?]+$/.test(path) && value && typeof value === "object") {
        const c = (await storage.getItem(`cache:${path}`, null as never)) as Record<string, unknown> | null;
        if (c?._merged && ts(c) > ts(value as Record<string, unknown>)) return c as T;
      }
      storage.setItem(`cache:${path}`, value as never).catch(() => {});
      O.rememberCache(path).catch(() => {});
      // Home: le scorte basse si contano sul magazzino del telefono (quello che si aggiorna a ogni movimento)
      if (path === "/api/stats/dashboard" && value && typeof value === "object") return { ...value, ...(await lowStockOverlay()) } as T;
    }
    return value;
  } catch (e) {
    // lavoro/cliente arrivato da un altro dispositivo e non ancora sul server: uso la copia del telefono
    if (method === "GET" && e instanceof ApiError && (e.status === 400 || e.status === 404) && /^\/api\/(jobs|customers|invoices|expenses)\/[^/?]+$/.test(path)) {
      const c = (await storage.getItem(`cache:${path}`, null as never)) as (T & { _merged?: boolean }) | null;
      if (c?._merged) return c;
    }
    // senza rete: per le letture uso l'ultima copia salvata sul telefono
    if (method === "GET" && unreachable(e)) {
      // Home e Lavori sul campo: i lavori in sospeso vengono dagli stessi lavori salvati visibili in "Lavori"
      if (path === "/api/stats/dashboard") return { ...(await O.offlineDashboard()), ...(await lowStockOverlay()) } as T;
      const cached = (await storage.getItem(`cache:${path}`, null as never)) as T | null;
      if (cached !== null && cached !== undefined) {
        if (path === "/api/auth/me") {
          servedFromCache = true;
          currentUser = cached as never;
        }
        return cached as T;
      }
      // telefono nuovo senza server: liste vuote (e salvate, così le aggiunte fatte offline compaiono)
      const empty = /^\/api\/(jobs|customers|invoices)(\?|$)/.test(path) ? [] : /^\/api\/expenses(\?|$)/.test(path) ? { items: [], total: 0, paid_total: 0 } : null;
      if (empty) {
        await storage.setItem(`cache:${path}`, empty as never);
        await O.rememberCache(path);
        return empty as T;
      }
      // mezzi: i furgoni del magazzino sul telefono
      if (path === "/api/vehicles") return (await L.localVans()) as T;
    }
    throw e;
  }
}

export async function serverRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API) {
    throw new ApiError("Dato non ancora presente su questo telefono", 0);
  }
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...((init.headers as Record<string, string>) ?? {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, { ...init, headers });
  } catch {
    throw new ApiError("Connessione al server non riuscita", 0);
  }
  if (res.status === 401 && !path.startsWith("/api/auth/login") && !path.startsWith("/api/auth/session")) {
    onUnauthorized?.();
    throw new ApiError("Sessione scaduta, effettua di nuovo l'accesso", 401);
  }
  if (!res.ok) {
    let detail = "Errore inatteso, riprova";
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") detail = body.detail;
    } catch {
      // ignore body parse errors
    }
    throw new ApiError(detail, res.status);
  }
  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
}

// Home e "Sintesi operativa": dopo ogni scrittura riuscita i riepiloghi si ricalcolano subito (senza riavviare o cambiare schermata)
const LIVE_KEYS = ["dashboard", "vehicle-costs-summary", "jobs", "flows", "cash", "vehicles", "archive-check-count", "calendar-events", "waste"];
let liveTimer: ReturnType<typeof setTimeout> | null = null;
export function refreshLive() {
  if (liveTimer) clearTimeout(liveTimer);
  liveTimer = setTimeout(() => {
    liveTimer = null;
    void queryClient.invalidateQueries({ predicate: (q) => LIVE_KEYS.includes(String(q.queryKey[0])) || (q.queryKey[0] === "parts" && q.queryKey[1] === "van") });
  }, 150);
}
const write = <T>(p: Promise<T>): Promise<T> =>
  p.then((v) => {
    refreshLive();
    return v;
  });

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, json: unknown) => write(request<T>(path, { method: "POST", body: JSON.stringify(json) })),
  put: <T>(path: string, json: unknown) => write(request<T>(path, { method: "PUT", body: JSON.stringify(json) })),
  patch: <T>(path: string, json: unknown) => write(request<T>(path, { method: "PATCH", body: JSON.stringify(json) })),
  delete: <T>(path: string) => write(request<T>(path, { method: "DELETE" })),
};
