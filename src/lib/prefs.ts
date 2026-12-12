// Preferenze dell'app salvate sul telefono (tema, dimensione, soglia scorte, promemoria, messaggio cliente).

import { useSyncExternalStore } from "react";

import { storage } from "@/src/utils/storage";

export interface Prefs {
  theme: "dark" | "light" | "tecnico" | "contrasto" | "system";
  weight: "leggero" | "bilanciato" | "ricco"; // peso grafico
  animations: boolean;
  haptics: boolean; // vibrazione leggera alla conferma
  deviceName: string;
  myVat: string; // Partita IVA dell'officina (per separare fatture emesse e ricevute)
  aiVoice: boolean; // leggi ad alta voce i consigli di Diesel AI // nome mostrato agli altri dispositivi nello scambio Wi-Fi
  uiSize: "standard" | "large";
  minStock: number; // soglia predefinita per i ricambi senza scorta minima propria
  reminderOn: boolean;
  reminderTime: string; // "HH:MM"
  msgTemplate: string;
  geminiKey: string; // chiave Google Gemini per Diesel AI (resta sul telefono)
  geminiModel: string;
  eobdModel: string; // modello Gemini usato solo in EOBD ("" = quello di Diesel AI)
  geminiModelPicked: boolean; // modello scelto dal selettore (non un vecchio predefinito)
  warehouseView: "full" | "compact" | "nophoto"; // vista prodotti in Magazzino
}

export const DEFAULT_TEMPLATE =
  "{officina}\nRiepilogo lavoro per {cliente}\nMezzo: {mezzo}\n{lavoro}\nTotale: {importo}\n\nPagamento con bonifico: IBAN {iban}\nGrazie!";

const DEFAULTS: Prefs = { theme: "dark", weight: "bilanciato", animations: true, haptics: true, deviceName: "", myVat: "", aiVoice: false, uiSize: "standard", minStock: 0, reminderOn: false, reminderTime: "19:00", msgTemplate: DEFAULT_TEMPLATE, geminiKey: "", geminiModel: "", geminiModelPicked: false, eobdModel: "", warehouseView: "full" };
const KEY = "app_prefs_v1";
let state: Prefs = DEFAULTS;
const listeners = new Set<() => void>();

export async function loadPrefs(): Promise<Prefs> {
  const saved = (await storage.getItem(KEY, null as never)) as Partial<Prefs> | null;
  state = { ...DEFAULTS, ...(saved ?? {}) };
  listeners.forEach((l) => l());
  return state;
}

export function getPrefs(): Prefs {
  return state;
}

export async function setPrefs(patch: Partial<Prefs>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
  await storage.setItem(KEY, state as never);
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}

// riempie il modello messaggio con i dati del lavoro
export function fillTemplate(tpl: string, v: Record<string, string>): string {
  return tpl.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? "").replace(/\n{3,}/g, "\n\n").trim();
}
