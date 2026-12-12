// Diesel AI con Google Gemini, chiamato direttamente dal telefono (https://generativelanguage.googleapis.com).
// Chiave API: Impostazioni > Diesel AI (oppure EXPO_PUBLIC_GEMINI_API_KEY nella build). Conversazioni salvate sul telefono.

import * as FS from "expo-file-system/legacy";
import { Platform } from "react-native";

import { aiStyleNote } from "@/src/lib/lab";
import { getPrefs } from "@/src/lib/prefs";
import { storage } from "@/src/utils/storage";
import { keepPhoto, photoUri } from "@/src/local/photos";
import { ACTIONS_PROMPT, buildDataContext, prepareActions, runActions, splitActions, type AiAction } from "@/src/lib/gemini-actions";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const OLD_DEFAULTS = ["gemini-2.5-flash"]; // vecchio predefinito salvato: passa al nuovo

const SYSTEM =
  "Sei Diesel AI, l'assistente di un'officina italiana specializzata in pompe d'iniezione, iniettori e iniezione diesel, " +
  "soprattutto su trattori e mezzi agricoli. Rispondi in italiano, in modo pratico e breve, con passaggi numerati quando servono. " +
  "Se ricevi una foto (codice errore, targhetta, pezzo, guasto) descrivi cosa vedi e cosa controllare. Non inventare codici o prezzi: se non sei sicuro dillo.";

// modello in uso: quello scelto dal selettore, altrimenti il predefinito
export function geminiModel(): string {
  const p = getPrefs();
  const saved = (p.geminiModel || "").trim();
  return !saved || (!p.geminiModelPicked && OLD_DEFAULTS.includes(saved)) ? DEFAULT_GEMINI_MODEL : saved;
}

export function geminiKey(): string {
  return (getPrefs().geminiKey || process.env.EXPO_PUBLIC_GEMINI_API_KEY || "").trim();
}

type Part = { text: string } | { inline_data: { mime_type: string; data: string } };
type Content = { role: "user" | "model"; parts: Part[] };

export async function geminiGenerate(contents: Content[], system = SYSTEM, signal?: AbortSignal, modelOverride?: string): Promise<string> {
  const key = geminiKey();
  if (!key) throw new Error("Manca la chiave di Google Gemini: aggiungila in Impostazioni > Diesel AI");
  const model = modelOverride || geminiModel();
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ system_instruction: { parts: [{ text: system }] }, contents }),
      signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new Error("Senza internet Diesel AI non può rispondere: riprova quando c'è rete");
  }
  const body = (await res.json().catch(() => null)) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
    error?: { message?: string; status?: string };
  } | null;
  if (!res.ok) {
    if (res.status === 400 || res.status === 403) throw new Error(`Chiave Gemini non valida o non abilitata (${body?.error?.message ?? res.status})`);
    if (res.status === 429) throw new Error("Limite di richieste Gemini raggiunto: riprova tra poco");
    throw new Error(body?.error?.message ?? "Gemini non risponde, riprova");
  }
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text.trim()) throw new Error("Gemini non ha dato una risposta, riprova con altre parole");
  return text.trim();
}

// modelli di testo che la chiave dell'utente può usare (elenco letto da Google: si aggiorna da solo quando escono versioni nuove)
export async function listGeminiModels(): Promise<{ id: string; label: string }[]> {
  const key = geminiKey();
  if (!key) return [];
  const res = await fetch(`${BASE}?pageSize=200`, { headers: { "x-goog-api-key": key } });
  if (!res.ok) return [];
  const body = (await res.json()) as { models?: { name: string; displayName?: string; supportedGenerationMethods?: string[] }[] };
  return (body.models ?? [])
    .filter((m) => (m.supportedGenerationMethods ?? ["generateContent"]).includes("generateContent") && /models\/gemini-/.test(m.name) && !/tts|live|image|banana|embedding|transcribe|audio|robotics|computer|decision|omni|customtools|latest/i.test(m.name))
    .map((m) => ({ id: m.name.replace("models/", ""), label: m.displayName || m.name.replace("models/", "") }));
}

// file locale (foto o audio) -> base64 per Gemini
export async function fileBase64(uri: string): Promise<string> {
  if (Platform.OS === "web" || uri.startsWith("data:") || uri.startsWith("blob:")) {
    if (uri.startsWith("data:")) return uri.slice(uri.indexOf(",") + 1);
    const blob = await (await fetch(uri)).blob();
    const dataUrl = await new Promise<string>((ok, ko) => {
      const r = new FileReader();
      r.onload = () => ok(String(r.result));
      r.onerror = () => ko(new Error("File non leggibile"));
      r.readAsDataURL(blob);
    });
    return dataUrl.slice(dataUrl.indexOf(",") + 1);
  }
  return FS.readAsStringAsync(uri, { encoding: FS.EncodingType.Base64 });
}

const audioMime = (name: string, mime?: string) => {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "m4a" || ext === "mp4" || ext === "aac") return "audio/aac";
  if (ext === "webm") return "audio/webm";
  if (ext === "ogg") return "audio/ogg";
  if (ext === "wav") return "audio/wav";
  if (ext === "mp3") return "audio/mp3";
  return mime || "audio/aac";
};

// voce -> testo con Gemini (niente server dell'officina)
export async function transcribeAudio(uri: string, name = "voce.m4a", mime?: string): Promise<string> {
  const data = await fileBase64(uri);
  const text = await geminiGenerate(
    [{ role: "user", parts: [{ inline_data: { mime_type: audioMime(name || uri, mime), data } }, { text: "Trascrivi esattamente in italiano quello che dice la voce. Rispondi solo con il testo trascritto, senza commenti. Se non si sente niente rispondi con una riga vuota." }] }],
    "Sei un servizio di trascrizione vocale in italiano.",
  ).catch((e: Error) => {
    if (/risposta/.test(e.message)) return "";
    throw e;
  });
  return text.replace(/^["“]|["”]$/g, "").trim();
}

// --- conversazioni salvate sul telefono ---
export interface LocalThread {
  id: string;
  title: string;
  last: string;
  updated_at: string;
}
export interface LocalMsg {
  id: string;
  role: "user" | "assistant";
  content: string;
  has_image: boolean;
  image?: string; // foto salvata nella cartella permanente (la prima)
  images?: string[]; // tutte le foto dell'invio (max 5)
  tools: { tool: string; text: string }[];
  actions?: AiAction[];
  actions_status?: "pending" | "done" | "cancelled" | null;
  choices?: string[]; // risposte rapide quando Diesel AI chiede un chiarimento
  action_results?: { id: string; ok: boolean; message: string }[];
  created_at: string;
}
const THREADS = "ai_threads_v1";
const MEMORY = "ai_memory_v1";
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export const listThreads = async () => ((await storage.getItem(THREADS, null as never)) as LocalThread[] | null) ?? [];
export const getMessages = async (id: string) => (((await storage.getItem(`ai_msgs_${id}`, null as never)) as LocalMsg[] | null) ?? []).map((m) => ({ ...m, image: photoUri(m.image) ?? undefined, images: m.images?.map((r) => photoUri(r)).filter((x): x is string => !!x) }));
export const listMemory = async () => ((await storage.getItem(MEMORY, null as never)) as { id: string; text: string }[] | null) ?? [];

export async function createThread(): Promise<LocalThread> {
  const t = { id: rid(), title: "Nuova conversazione", last: "", updated_at: new Date().toISOString() };
  await storage.setItem(THREADS, [t, ...(await listThreads())] as never);
  return t;
}
export async function deleteThread(id: string) {
  await storage.setItem(THREADS, (await listThreads()).filter((t) => t.id !== id) as never);
  await storage.removeItem?.(`ai_msgs_${id}`);
}
export async function deleteMemory(id: string) {
  await storage.setItem(MEMORY, (await listMemory()).filter((m) => m.id !== id) as never);
}

type InFile = { uri: string; mimeType?: string };
export const MAX_AI_PHOTOS = 5;

export async function chatLocal(threadId: string, text: string, input: InFile | InFile[] | null, signal?: AbortSignal) {
  const files = (Array.isArray(input) ? input : input ? [input] : []).slice(0, MAX_AI_PHOTOS);
  const image = files[0] ?? null;
  const raw = ((await storage.getItem(`ai_msgs_${threadId}`, null as never)) as LocalMsg[] | null) ?? [];
  const memory = await listMemory();
  const tools: LocalMsg["tools"] = [];
  // "ricorda che…": resta nella memoria permanente
  const rem = text.match(/^\s*ricorda(?:ti)?(?: che)?\s+(.{3,300})/i);
  if (rem) {
    await storage.setItem(MEMORY, [...memory, { id: rid(), text: rem[1].trim() }] as never);
    tools.push({ tool: "ricorda", text: "Salvato in memoria" });
  }
  const mem = (await listMemory()).map((m) => `- ${m.text}`).join("\n");
  // cronologia solo testuale: le foto già elaborate non vengono rimandate (chat leggera anche dopo molte foto)
  const history: Content[] = raw.slice(-20).map((m) => ({ role: m.role === "user" ? "user" : "model", parts: [{ text: m.content || "(allegato)" }] }));
  const isDoc = !!image && files.every((f) => !(f.mimeType || "image/jpeg").startsWith("image/"));
  const many = files.length > 1;
  const hint = many
    ? `\n(Sono ${files.length} foto/documenti in ordine: analizzali TUTTI e fai UN UNICO riepilogo con tutti i prodotti rilevati in un solo blocco "articoli", senza ripetere lo stesso codice.)`
    : image ? "\n(Riconosci il tipo di documento, pezzo, mezzo o slide e la destinazione giusta; se è ambiguo chiedi con le scelte rapide.)" : "";
  const parts: Part[] = [];
  for (const [i, f] of files.entries()) {
    if (many) parts.push({ text: `Foto ${i + 1}/${files.length}:` });
    parts.push({ inline_data: { mime_type: f.mimeType || "image/jpeg", data: await fileBase64(f.uri) } });
  }
  parts.push({ text: (text || (isDoc ? "Leggi questo documento" : many ? "Guarda queste foto" : "Guarda questa foto")) + hint });
  const data = await buildDataContext(text);
  const system = `${SYSTEM}${aiStyleNote()}${mem ? `\nCose da ricordare sull'officina:\n${mem}` : ""}\n${ACTIONS_PROMPT}\nDATI DEL TELEFONO:\n${data}`;
  const full = await geminiGenerate([...history, { role: "user", parts }], system, signal);
  const split = splitActions(full);
  const savedAll: string[] = [];
  for (const f of files) if ((f.mimeType || "image/jpeg").startsWith("image/")) {
    const r = await keepPhoto(f.uri, "diesel-ai").catch(() => undefined);
    if (r) savedAll.push(r);
  }
  const saved = savedAll[0];
  const prep = await prepareActions(split.payload);
  // schede tecniche: allego la foto inviata ora (o l'ultima della conversazione, se l'utente sta rispondendo a una domanda)
  const lastImg = saved ?? [...raw].reverse().find((m) => m.role === "user" && m.image)?.image;
  for (const a of prep.actions) if (a.type === "nuova_scheda_tecnica" && lastImg) a.data._image = lastImg;
  const reply = (split.text + prep.note).trim() || "Ecco le operazioni proposte.";
  if (prep.actions.length) tools.push({ tool: "modifica_dati", text: `${prep.actions.length} operazioni da confermare` });

  const now = new Date().toISOString();
  const user: LocalMsg = { id: rid(), role: "user", content: text || (isDoc ? "Leggi questo documento" : many ? `Guarda queste ${files.length} foto` : "Guarda questa foto"), has_image: savedAll.length > 0, image: saved, ...(savedAll.length > 1 ? { images: savedAll } : {}), tools: [], created_at: now };
  const message: LocalMsg = { id: rid(), role: "assistant", content: reply, has_image: false, tools, created_at: now, ...(prep.actions.length ? { actions: prep.actions, actions_status: "pending" as const } : {}), ...(prep.choices.length ? { choices: prep.choices } : {}) };
  await storage.setItem(`ai_msgs_${threadId}`, [...raw, user, message].slice(-200) as never);
  const threads = await listThreads();
  const cur = threads.find((t) => t.id === threadId);
  const title = cur && cur.title !== "Nuova conversazione" ? cur.title : (text || "Foto").slice(0, 60);
  await storage.setItem(THREADS, [{ id: threadId, title, last: reply.slice(0, 120), updated_at: now }, ...threads.filter((t) => t.id !== threadId)] as never);
  return { user: { ...user, image: photoUri(saved) ?? undefined, images: savedAll.length > 1 ? savedAll.map((r) => photoUri(r) ?? r) : undefined }, message, title };
}

// conferma (solo le operazioni scelte) o annulla le proposte di un messaggio: è l'unico punto in cui Diesel AI scrive dati
export async function decideActions(threadId: string, messageId: string, confirm: boolean, chosen: string[]) {
  const raw = ((await storage.getItem(`ai_msgs_${threadId}`, null as never)) as LocalMsg[] | null) ?? [];
  const msg = raw.find((m) => m.id === messageId);
  if (!msg?.actions?.length || msg.actions_status !== "pending") throw new Error("Operazioni già decise");
  const pick = msg.actions.filter((a) => chosen.includes(a.id));
  const results = confirm ? await runActions(pick) : [];
  msg.actions_status = confirm ? "done" : "cancelled";
  msg.action_results = confirm ? [...results, ...msg.actions.filter((a) => !chosen.includes(a.id)).map((a) => ({ id: a.id, ok: false, message: "Esclusa" }))] : [];
  await storage.setItem(`ai_msgs_${threadId}`, raw as never);
  return { status: msg.actions_status, results };
}
