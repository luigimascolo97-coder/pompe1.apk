// Controllo qualità dell'archivio sul telefono: schede incomplete, prezzi mancanti/anomali, possibili doppioni.
// Solo lettura: le correzioni proposte si applicano dalla schermata Controllo archivio, dopo conferma.
import { api } from "@/src/lib/api";
import { db } from "@/src/local/store";

export interface Issue {
  id: string;
  group: "Magazzino" | "Lavori" | "Clienti" | "Gasolio";
  severity: "alta" | "media" | "bassa";
  title: string;
  detail: string;
  open?: string; // schermata per correggere a mano
  fix?: { label: string; preview: string; run: () => Promise<void> };
}

const eur = (n: number) => `${n.toFixed(2).replace(".", ",")} €`;
const r2 = (n: number) => Math.round(n * 100) / 100;
const norm = (s: unknown) => String(s ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");
type Rec = Record<string, unknown>;

export async function checkArchive(markup = 0.3): Promise<Issue[]> {
  const out: Issue[] = [];
  const parts = (await db()).parts.filter((p) => !p.deleted_at);

  for (const p of parts) {
    const where = p.vehicle_id ? "Furgone" : "Officina";
    if (!p.vehicle_id && p.purchase_price > 0 && p.sale_price > 0 && p.sale_price < p.purchase_price) {
      const sale = r2(p.purchase_price * (1 + markup));
      out.push({
        id: `sale-low-${p.id}`, group: "Magazzino", severity: "alta", title: `${p.name}: vendita sotto l'acquisto`,
        detail: `${where} · acquisto ${eur(p.purchase_price)}, vendita ${eur(p.sale_price)}`, open: `/ricambio/${p.id}`,
        fix: { label: `Vendita a ${eur(sale)}`, preview: `Prezzo di vendita di "${p.name}": ${eur(p.sale_price)} → ${eur(sale)} (acquisto + ${Math.round(markup * 100)}%)`, run: async () => void (await api.patch(`/api/parts/${p.id}`, { sale_price: sale })) },
      });
    } else if (!p.vehicle_id && p.purchase_price > 0 && !p.sale_price) {
      const sale = r2(p.purchase_price * (1 + markup));
      out.push({
        id: `sale-miss-${p.id}`, group: "Magazzino", severity: "media", title: `${p.name}: manca il prezzo di vendita`,
        detail: `${where} · acquisto ${eur(p.purchase_price)}`, open: `/ricambio/${p.id}`,
        fix: { label: `Vendita a ${eur(sale)}`, preview: `Prezzo di vendita di "${p.name}": vuoto → ${eur(sale)} (acquisto + ${Math.round(markup * 100)}%)`, run: async () => void (await api.patch(`/api/parts/${p.id}`, { sale_price: sale })) },
      });
    }
    if (!p.vehicle_id && !p.purchase_price) out.push({ id: `buy-miss-${p.id}`, group: "Magazzino", severity: "media", title: `${p.name}: manca il prezzo d'acquisto`, detail: `${where}${p.supplier ? ` · ${p.supplier}` : ""}`, open: `/ricambio/${p.id}` });
    if (!String(p.code ?? "").trim()) out.push({ id: `code-${p.id}`, group: "Magazzino", severity: "bassa", title: `${p.name}: senza codice`, detail: `${where} · più difficile da ritrovare e da abbinare alle fatture`, open: `/ricambio/${p.id}` });
    if (p.quantity < 0) out.push({ id: `neg-${p.id}`, group: "Magazzino", severity: "alta", title: `${p.name}: quantità negativa`, detail: `${where} · ${p.quantity} pz`, open: `/ricambio/${p.id}` });
  }

  // possibili doppioni nello stesso magazzino (stesso codice, o stesso nome se senza codice)
  const groups = new Map<string, typeof parts>();
  for (const p of parts) {
    const k = `${p.vehicle_id ?? ""}#${norm(p.code) || `N:${norm(p.name)}`}`;
    groups.set(k, [...(groups.get(k) ?? []), p]);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const [keep, ...rest] = [...list].sort((a, b) => Number(!!b.purchase_price) - Number(!!a.purchase_price) || b.quantity - a.quantity);
    const total = r2(list.reduce((a, p) => a + p.quantity, 0));
    const where = keep.vehicle_id ? "Furgone" : "Officina";
    out.push({
      id: `dup-${keep.id}`, group: "Magazzino", severity: "alta", title: `Possibile doppione: ${keep.name}`,
      detail: `${where} · ${list.length} schede${keep.code ? ` con codice ${keep.code}` : " con lo stesso nome"} (${list.map((p) => `${p.quantity} pz`).join(" + ")})`, open: `/ricambio/${keep.id}`,
      // nel furgone le quantità sono legate all'officina: lì si corregge a mano
      fix: keep.vehicle_id ? undefined : {
        label: "Unisci in una scheda",
        preview: `Tengo "${keep.name}"${keep.code ? ` (${keep.code})` : ""} con ${total} pz ed elimino ${rest.length} scheda doppia. Foto, prezzo e fornitore della scheda tenuta restano.`,
        run: async () => {
          await api.patch(`/api/parts/${keep.id}`, { quantity: total });
          for (const p of rest) await api.delete(`/api/parts/${p.id}`);
        },
      },
    });
  }

  const [jobs, customers, costs] = await Promise.all([
    api.get<Rec[]>("/api/jobs").catch(() => [] as Rec[]),
    api.get<Rec[]>("/api/customers").catch(() => [] as Rec[]),
    api.get<{ vehicles: Rec[] }>(`/api/vehicles/costs?year=${new Date().getFullYear()}`).catch(() => ({ vehicles: [] as Rec[] })),
  ]);
  for (const j of jobs ?? []) {
    const who = String(j.customer_name || "Senza cliente");
    if (j.status === "completato" && !Number(j.price)) out.push({ id: `job-price-${j.id}`, group: "Lavori", severity: "alta", title: `Lavoro completato senza importo`, detail: `${who} · ${String(j.description ?? "").slice(0, 60)}`, open: `/lavoro/${j.id}` });
    if (!j.customer_id) out.push({ id: `job-cust-${j.id}`, group: "Lavori", severity: "media", title: `Lavoro senza cliente`, detail: String(j.description ?? "").slice(0, 60) || "—", open: `/lavoro/${j.id}` });
  }
  const seenNames = new Map<string, Rec>();
  for (const c of customers ?? []) {
    if (!String(c.phone ?? "").trim()) out.push({ id: `cust-phone-${c.id}`, group: "Clienti", severity: "bassa", title: `${c.name}: manca il telefono`, detail: "Serve per mandare riepiloghi e avvisi", open: `/cliente/${c.id}` });
    const k = norm(c.name);
    if (k && seenNames.has(k)) out.push({ id: `cust-dup-${c.id}`, group: "Clienti", severity: "media", title: `Possibile cliente doppio: ${c.name}`, detail: "Due schede con lo stesso nome", open: `/cliente/${c.id}` });
    else if (k) seenNames.set(k, c);
  }
  for (const v of costs?.vehicles ?? []) {
    for (const it of (v.items as Rec[]) ?? []) {
      const ppl = Number(it.price_per_liter) || (Number(it.liters) ? Number(it.amount) / Number(it.liters) : 0);
      if (it.kind === "carburante" && ppl && (ppl < 0.8 || ppl > 3)) out.push({ id: `fuel-${it.id}`, group: "Gasolio", severity: "media", title: `${v.name}: prezzo al litro strano`, detail: `${String(it.date)} · ${eur(Number(it.amount))} per ${it.liters} L = ${ppl.toFixed(3).replace(".", ",")} €/L`, open: `/gasolio/${v.vehicle_id}` });
    }
  }
  const rank = { alta: 0, media: 1, bassa: 2 };
  return out.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
