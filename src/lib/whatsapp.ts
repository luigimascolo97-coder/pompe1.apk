// Promemoria pagamento via WhatsApp (link wa.me con messaggio precompilato e firma officina).

import { Linking } from "react-native";

import { eurRaw, fmtDate } from "@/src/lib/format";
import type { Invoice, Settings } from "@/src/lib/types";

// Numero in formato internazionale senza "+": i cellulari italiani senza prefisso ricevono il 39.
export function waNumber(phone: string): string {
  let digits = (phone || "").replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length >= 9 && digits.length <= 10 && digits.startsWith("3")) digits = `39${digits}`;
  else if (digits.length >= 6 && digits.length <= 11 && digits.startsWith("0")) digits = `39${digits}`; // fisso italiano
  return digits;
}

export function formatIban(iban: string): string {
  return (iban || "").replace(/(.{4})/g, "$1 ").trim();
}

export function reminderMessage(invoice: Invoice, settings?: Settings | null): string {
  const residuo = Math.max(invoice.amount - invoice.paid_amount, 0);
  const scaduta = invoice.status === "scaduta";
  const lines = [
    `Gentile ${invoice.customer_name},`,
    `le ricordiamo che la fattura n. ${invoice.number} del ${fmtDate(invoice.issue_date)} ` +
      `${scaduta ? "è scaduta il" : "scade il"} ${fmtDate(invoice.due_date)}.`,
    `Importo da saldare: ${eurRaw(residuo)}.`,
  ];
  if (settings?.iban) {
    lines.push(`Può effettuare il bonifico su IBAN ${formatIban(settings.iban)}${settings.name ? ` intestato a ${settings.name}` : ""}, causale "Saldo fattura ${invoice.number}", oppure pagare in officina.`);
  } else {
    lines.push("Può effettuare il pagamento con bonifico o in officina.");
  }
  lines.push("Se ha già provveduto, ignori pure questo messaggio.");
  lines.push(settings?.name ? `Grazie e cordiali saluti,\n${settings.name}${settings.phone ? ` · ${settings.phone}` : ""}` : "Grazie e cordiali saluti.");
  return lines.join("\n");
}

export function pickupMessage(stock: { olio: number; filtri: number }, company: string, settings?: Settings | null): string {
  const n = (v: number) => String(Math.max(v, 0)).replace(".", ",");
  const what = [stock.olio > 0 ? `olio esausto (circa ${n(stock.olio)} L)` : "", stock.filtri > 0 ? `filtri usati (circa ${n(stock.filtri)} kg)` : ""].filter(Boolean);
  if (!what.length) what.push("olio esausto e filtri usati");
  return [
    `Buongiorno ${company},`,
    `${settings?.name ? `sono ${settings.name}` : "vi scrivo dall'officina"}: vorrei prenotare il prossimo ritiro di ${what.join(" e ")}${settings?.address ? ` presso ${settings.address}` : ""}.`,
    "Quando potete passare? Grazie, cordiali saluti.",
    settings?.name ? `${settings.name}${settings.phone ? ` · ${settings.phone}` : ""}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export async function openWhatsApp(phone: string, text: string): Promise<void> {
  await Linking.openURL(`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(text)}`);
}

export async function sendPaymentReminder(invoice: Invoice, phone: string, settings?: Settings | null): Promise<void> {
  const url = `https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(reminderMessage(invoice, settings))}`;
  await Linking.openURL(url);
}
