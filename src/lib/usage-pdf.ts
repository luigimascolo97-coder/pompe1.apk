// Report PDF dei consumi mensili del furgone (per il commercialista).
// Telefono: genera il PDF e apre la condivisione; web: apre la stampa (Salva come PDF).

import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { eurRaw } from "@/src/lib/format";
import type { Settings } from "@/src/lib/types";

export interface UsageReport {
  month: string;
  pieces: number;
  value: number;
  jobs: number;
  groups: { job_id: string | null; label: string; pieces: number; value: number; items: { name: string; code: string; quantity: number; value: number }[] }[];
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

export function usageHtml(d: UsageReport, monthLabel: string, vehicleName: string, shop: Settings | undefined): string {
  const shopLines = [shop?.name, shop?.address, shop?.piva ? `P.IVA ${shop.piva}` : "", shop?.phone].filter(Boolean).map((l) => esc(String(l)));
  const rows = d.groups
    .map(
      (g) => `
      <tr class="group"><td colspan="2">${esc(g.label)}</td><td class="num">${g.pieces}</td><td class="num">${eurRaw(g.value)}</td></tr>
      ${g.items.map((i) => `<tr><td class="ind">${esc(i.name)}</td><td>${esc(i.code || "")}</td><td class="num">${i.quantity}</td><td class="num">${eurRaw(i.value)}</td></tr>`).join("")}`,
    )
    .join("");
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Consumi furgone ${esc(vehicleName)} ${esc(monthLabel)}</title><style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #111; padding: 28px; font-size: 12px; }
    h1 { font-size: 20px; margin: 0 0 4px; text-transform: uppercase; }
    .muted { color: #666; }
    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 16px; }
    .kpis { display: flex; gap: 12px; margin-bottom: 16px; }
    .kpi { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 8px 10px; }
    .kpi b { font-size: 16px; display: block; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #111; padding: 6px 4px; font-size: 11px; text-transform: uppercase; }
    td { padding: 5px 4px; border-bottom: 1px solid #eee; }
    tr.group td { font-weight: bold; background: #f3f3f3; border-top: 1px solid #ccc; }
    td.ind { padding-left: 16px; }
    .num { text-align: right; white-space: nowrap; }
    tfoot td { font-weight: bold; border-top: 2px solid #111; }
  </style></head><body>
    <div class="head">
      <div><h1>Consumi furgone</h1><div>${esc(vehicleName)} · ${esc(monthLabel)}</div></div>
      <div class="muted" style="text-align:right">${shopLines.join("<br/>")}</div>
    </div>
    <div class="kpis">
      <div class="kpi"><span class="muted">Valore usato</span><b>${eurRaw(d.value)}</b></div>
      <div class="kpi"><span class="muted">Pezzi</span><b>${d.pieces}</b></div>
      <div class="kpi"><span class="muted">Lavori</span><b>${d.jobs}</b></div>
    </div>
    ${
      d.groups.length
        ? `<table><thead><tr><th>Lavoro / ricambio</th><th>Codice</th><th class="num">Q.tà</th><th class="num">Valore</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr><td colspan="2">Totale</td><td class="num">${d.pieces}</td><td class="num">${eurRaw(d.value)}</td></tr></tfoot></table>`
        : `<p class="muted">Nessun consumo registrato in questo mese.</p>`
    }
    <p class="muted" style="margin-top:18px">Valori al prezzo di vendita dei ricambi; i resi dai lavori sono sottratti. Generato il ${new Date().toLocaleDateString("it-IT")}.</p>
  </body></html>`;
}

export async function shareUsagePdf(html: string, fileTitle: string): Promise<void> {
  if (Platform.OS === "web") {
    // expo-print su web stampa la pagina dell'app: stampo il report in un iframe nascosto
    const frame = document.createElement("iframe");
    frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
    document.body.appendChild(frame);
    const doc = frame.contentWindow?.document;
    if (!doc || !frame.contentWindow) {
      frame.remove();
      throw new Error("Stampa non disponibile nel browser");
    }
    doc.open();
    doc.write(html);
    doc.close();
    const prevTitle = document.title;
    document.title = fileTitle;
    await new Promise((r) => setTimeout(r, 250));
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => {
      frame.remove();
      document.title = prevTitle;
    }, 1000);
    return;
  }
  const { uri } = await Print.printToFileAsync({ html });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: fileTitle });
  } else {
    await Print.printAsync({ uri });
  }
}
