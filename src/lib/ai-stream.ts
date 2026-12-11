// Chat Diesel AI con Google Gemini (diretto dal telefono): stessa interfaccia di prima, risposta e messaggio finale.

import { chatLocal } from "@/src/lib/gemini";
import type { LocalFile } from "@/src/utils/upload";
import type { AiAction } from "@/src/lib/gemini-actions";

export interface AiMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  has_image: boolean;
  image?: string;
  tools: { tool: string; text: string }[];
  actions?: AiAction[];
  choices?: string[];
  actions_status?: "pending" | "running" | "done" | "cancelled" | null;
  action_results?: { id: string; ok: boolean; message: string }[];
  created_at: string;
}

export type AiEvent =
  | { type: "delta"; text: string }
  | { type: "status"; text: string }
  | { type: "error"; text: string }
  | { type: "actions"; actions: AiAction[] }
  | { type: "done"; user: AiMessage; message: AiMessage; title?: string };

export async function streamAiChat(threadId: string, text: string, image: LocalFile | null, onEvent: (e: AiEvent) => void, signal?: AbortSignal): Promise<void> {
  onEvent({ type: "status", text: image ? (image.mimeType?.startsWith("image/") === false ? "Gemini legge il documento…" : "Gemini guarda la foto…") : "Gemini sta pensando…" });
  const r = await chatLocal(threadId, text, image ? { uri: image.uri, mimeType: image.mimeType } : null, signal);
  onEvent({ type: "delta", text: r.message.content });
  onEvent({ type: "done", user: r.user, message: r.message, title: r.title });
}
