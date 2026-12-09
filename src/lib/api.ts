// HTTP client: base URL da EXPO_PUBLIC_BACKEND_URL, token JWT nello storage sicuro.

import { storage } from "@/src/utils/storage";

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
  return storage.secureGet(TOKEN_KEY, null);
}

let currentUser: { name?: string; email?: string } | null = null;

async function localFirst<T>(path: string, init: RequestInit): Promise<{ hit: boolean; value?: T }> {
  const { localEnabled } = await import("@/src/local/store");
  if (!(await localEnabled())) return { hit: false };
  const method = (init.method ?? "GET").toUpperCase();
  const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
  const L = await import("@/src/local/warehouse");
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

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const local = await localFirst<T>(path, init);
  if (local.hit) return local.value as T;
  const method = (init.method ?? "GET").toUpperCase();
  try {
    const value = await serverRequest<T>(path, init);
    if (path === "/api/auth/me") currentUser = value as never;
    // copia per l'uso senza rete (non le ricerche né la copia del magazzino)
    if (method === "GET" && !/[?&]search=./.test(path) && !path.startsWith("/api/offline/") && !path.startsWith("/api/export/")) storage.setItem(`cache:${path}`, value as never).catch(() => {});
    return value;
  } catch (e) {
    // senza rete: per le letture uso l'ultima copia salvata sul telefono
    if (method === "GET" && e instanceof ApiError && e.status === 0) {
      const cached = (await storage.getItem(`cache:${path}`, null as never)) as T | null;
      if (cached !== null && cached !== undefined) return cached as T;
    }
    throw e;
  }
}

async function serverRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!API) {
    throw new ApiError("EXPO_PUBLIC_BACKEND_URL non configurata", 0);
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

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, json: unknown) => request<T>(path, { method: "POST", body: JSON.stringify(json) }),
  put: <T>(path: string, json: unknown) => request<T>(path, { method: "PUT", body: JSON.stringify(json) }),
  patch: <T>(path: string, json: unknown) => request<T>(path, { method: "PATCH", body: JSON.stringify(json) }),
  delete: <T>(path: string) => request<T>(path, { method: "DELETE" }),
};

export interface LoginResponse {
  access_token: string;
  token_type: string;
  expires_in: number;
  user: import("@/src/lib/types").User;
}

export async function loginRequest(email: string, password: string): Promise<import("@/src/lib/types").User> {
  const data = await request<LoginResponse>("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  await storage.secureSet(TOKEN_KEY, data.access_token);
  currentUser = data.user;
  return data.user;
}

// Accesso con Google: il backend scambia il session_id (una sola volta) e restituisce il token di sessione
export async function googleSessionRequest(sessionId: string): Promise<import("@/src/lib/types").User> {
  const data = await request<{ session_token: string; user: import("@/src/lib/types").User }>("/api/auth/session", {
    method: "POST",
    body: JSON.stringify({ session_id: sessionId }),
  });
  await storage.secureSet(TOKEN_KEY, data.session_token);
  return data.user;
}
