// Consigli e analisi "una tantum" di Diesel AI (Controllo archivio, Grafici, Entrate e Uscite): sola lettura, nessuna modifica ai dati.
import * as Speech from "expo-speech";

import { buildDataContext } from "@/src/lib/gemini-actions";
import { geminiGenerate } from "@/src/lib/gemini";

const SYSTEM = `Sei Diesel AI, consulente di un'officina di pompe e iniettori diesel. Rispondi in italiano, pratico e sintetico:
massimo 8 punti elenco brevi, cifre in euro, niente premesse. Evidenzia picchi di spesa, cali di margine, anomalie, scadenze vicine,
lavori chiusi senza prezzo e ricambi fermi o che girano molto. Non inventare dati: usa solo quelli forniti.`;

export async function askAdvice(topic: string, data: unknown, withArchive = true): Promise<string> {
  const archive = withArchive ? `\nARCHIVIO DEL TELEFONO:\n${await buildDataContext()}` : "";
  const text = `${topic}\nDATI AGGREGATI:\n${JSON.stringify(data).slice(0, 30000)}${archive}`;
  return (await geminiGenerate([{ role: "user", parts: [{ text }] }], SYSTEM)).trim();
}

// stessa voce di sistema usata da Diesel AI
export function speakText(t: string) {
  const clean = t.replace(/\*\*/g, "").replace(/^\s*[-*•]\s+/gm, "").replace(/#+\s/g, "").replace(/\n{2,}/g, ". ").slice(0, 1500);
  Speech.stop();
  Speech.speak(clean, { language: "it-IT", rate: 1.02 });
}
export const stopSpeaking = () => Speech.stop();
