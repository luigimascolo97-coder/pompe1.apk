// Streaming SSE della chat Diesel AI: invia testo (+ foto) e riceve delta, stato strumenti e messaggio finale.

import { fetch as expoFetch } from "expo/fetch";
import { Platform } from "react-native";

import { getToken } from "@/src/lib/api";
import { toFormDataPart, type LocalFile } from "@/src/utils/upload";

export interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  has_image: boolean;
  tools: { tool: string; text: string }[];
  actions?: { id: string; type: string; summary: string }[];
  actions_status?: "pending" | "running" | "done" | "cancelled" | null;
  action_results?: { id: string; ok: boolean; message: string }[];
  created_at: string;
}

export type AiEvent =
  | { type: "delta"; text: string }
  | { type: "status"; text: string }
  | { type: "error"; text: string }
  | { type: "actions"; actions: { id: string; type: string; summary: string }[] }
  | { type: "done"; user: AiMessage; message: AiMessage; title?: string };

export async function streamAiChat(threadId: string, text: string, image: LocalFile | null, onEvent: (e: AiEvent) => void, signal?: AbortSignal): Promise<void> {
  const form = new FormData();
  form.append("text", text);
  if (image) form.append("file", await toFormDataPart(image), image.name || "foto.jpg");
  const token = await getToken();
  const doFetch = (Platform.OS === "web" ? fetch : expoFetch) as typeof fetch;
  const res = await doFetch(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/ai/threads/${threadId}/chat`, {
    method: "POST",
    body: form,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    signal,
  });
  if (!res.ok) {
    let detail = "L'assistente non risponde, riprova";
    try {
      const b = await res.json();
      if (typeof b?.detail === "string") detail = b.detail;
    } catch {
      // risposta non JSON
    }
    throw new Error(detail);
  }
  const handle = (chunk: string) => {
    for (const line of chunk.split("\n")) {
      if (!line.startsWith("data: ")) continue;
      let ev: AiEvent;
      try {
        ev = JSON.parse(line.slice(6)) as AiEvent;
      } catch {
        continue; // riga incompleta
      }
      if (ev.type === "error") throw new Error(ev.text);
      onEvent(ev);
    }
  };
  const reader = res.body?.getReader();
  if (!reader) {
    handle(await res.text());
    return;
  }
  const decoder = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += decoder.decode(value, { stream: true });
    const parts = buf.split("\n\n");
    buf = parts.pop() ?? "";
    parts.forEach(handle);
  }
  if (buf.trim()) handle(buf);
}
