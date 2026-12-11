import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useState } from "react";
import { FlatList, Modal, Platform, RefreshControl, Text, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { fmtDate, parseImporto, todayStr } from "@/src/lib/format";
import type { Settings } from "@/src/lib/types";
import { openWhatsApp, pickupMessage } from "@/src/lib/whatsapp";
import { shareUsagePdf } from "@/src/lib/usage-pdf";
import { safeBack } from "@/src/navigation";
import { Button, Card, Chip, ConfirmDialog, EmptyState, ErrorBanner, FAB, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface WasteEntry {
  id: string;
  kind: "carico" | "scarico";
  waste: "olio" | "filtri";
  quantity: number;
  date: string;
  fir: string;
  company: string;
  notes: string;
  created_at?: string;
}
interface WasteStatus {
  entries: WasteEntry[];
  stock: { olio: number; filtri: number };
  last_pickup: string | null;
  next_pickup: string | null;
  company: string;
  company_phone: string;
}

const UNIT = { olio: "L", filtri: "kg" } as const;
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);
const num = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

// Registro di carico/scarico per i controlli: righe in ordine cronologico con giacenza progressiva
function registerHtml(s: WasteStatus, year: number | null, shop: Settings | undefined): string {
  const all = [...s.entries].sort((a, b) => a.date.localeCompare(b.date) || String(a.created_at ?? "").localeCompare(String(b.created_at ?? "")));
  const bal = { olio: 0, filtri: 0 };
  const start = { olio: 0, filtri: 0 };
  const rows: string[] = [];
  let n = 0;
  for (const e of all) {
    const before = year !== null && Number(e.date.slice(0, 4)) < year;
    bal[e.waste] += e.kind === "carico" ? e.quantity : -e.quantity;
    if (before) {
      start[e.waste] = bal[e.waste];
      continue;
    }
    if (year !== null && Number(e.date.slice(0, 4)) > year) continue;
    n += 1;
    rows.push(
      `<tr><td class="num">${n}</td><td>${fmtDate(e.date)}</td><td>${e.kind === "scarico" ? "Scarico (ritiro)" : "Carico"}</td><td>${LABEL[e.waste]}</td>` +
        `<td class="num">${e.kind === "carico" ? num(e.quantity) : ""}</td><td class="num">${e.kind === "scarico" ? num(e.quantity) : ""}</td><td class="num">${num(bal[e.waste])} ${UNIT[e.waste]}</td>` +
        `<td>${e.kind === "scarico" ? esc(e.company || "") : ""}</td><td>${esc(e.fir || "")}</td></tr>`,
    );
  }
  const shopLines = [shop?.name, shop?.address, shop?.piva ? `P.IVA ${shop.piva}` : "", shop?.cf ? `C.F. ${shop.cf}` : ""].filter(Boolean).map((l) => esc(String(l)));
  const period = year === null ? "Tutte le registrazioni" : `Anno ${year}`;
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Registro olio e filtri ${year ?? ""}</title><style>
    body { font-family: -apple-system, Helvetica, Arial, sans-serif; color: #111; padding: 28px; font-size: 11px; }
    h1 { font-size: 18px; margin: 0 0 4px; text-transform: uppercase; }
    .muted { color: #666; }
    .head { display: flex; justify-content: space-between; border-bottom: 2px solid #111; padding-bottom: 12px; margin-bottom: 14px; }
    .kpis { display: flex; gap: 10px; margin-bottom: 14px; }
    .kpi { flex: 1; border: 1px solid #ccc; border-radius: 6px; padding: 6px 8px; }
    .kpi b { font-size: 14px; display: block; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; border-bottom: 1px solid #111; padding: 5px 3px; font-size: 10px; text-transform: uppercase; }
    td { padding: 4px 3px; border-bottom: 1px solid #eee; }
    .num { text-align: right; white-space: nowrap; }
    .sign { margin-top: 40px; display: flex; justify-content: space-between; }
    .sign div { width: 40%; border-top: 1px solid #111; padding-top: 4px; text-align: center; }
  </style></head><body>
    <div class="head">
      <div><h1>Registro carico e scarico</h1><div>Olio esausto e filtri usati · ${esc(period)}</div><div class="muted">Ditta per i ritiri: ${esc(s.company)}</div></div>
      <div class="muted" style="text-align:right">${shopLines.join("<br/>")}</div>
    </div>
    <div class="kpis">
      ${year !== null ? `<div class="kpi"><span class="muted">Giacenza iniziale</span><b>${num(start.olio)} L · ${num(start.filtri)} kg</b></div>` : ""}
      <div class="kpi"><span class="muted">Giacenza finale</span><b>${num(bal.olio)} L · ${num(bal.filtri)} kg</b></div>
      <div class="kpi"><span class="muted">Ultimo ritiro</span><b>${s.last_pickup ? fmtDate(s.last_pickup) : "—"}</b></div>
    </div>
    ${
      rows.length
        ? `<table><thead><tr><th class="num">N.</th><th>Data</th><th>Operazione</th><th>Rifiuto</th><th class="num">Carico</th><th class="num">Scarico</th><th class="num">Giacenza</th><th>Trasportatore</th><th>N. FIR</th></tr></thead><tbody>${rows.join("")}</tbody></table>`
        : `<p class="muted">Nessuna registrazione nel periodo.</p>`
    }
    <div class="sign"><div>Data</div><div>Firma del responsabile</div></div>
    <p class="muted" style="margin-top:18px">Olio in litri, filtri in kg. Generato il ${new Date().toLocaleDateString("it-IT")}.</p>
  </body></html>`;
}
const LABEL = { olio: "Olio esausto", filtri: "Filtri usati" } as const;

export default function RifiutiRoute() {
  return (
    <Protected>
      <Rifiuti />
    </Protected>
  );
}

function Rifiuti() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"carico" | "scarico">("carico");
  const [waste, setWaste] = useState<"olio" | "filtri">("olio");
  const [qty, setQty] = useState("");
  const [day, setDay] = useState(todayStr());
  const [fir, setFir] = useState("");
  const [company, setCompany] = useState("Ecologia de Vita");
  const [error, setError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<WasteEntry | null>(null);
  const [pdfYear, setPdfYear] = useState<number | null>(new Date().getFullYear());
  const [printing, setPrinting] = useState(false);
  const [contact, setContact] = useState<{ company: string; phone: string; send: boolean } | null>(null);
  const [contactError, setContactError] = useState<string | null>(null);
  const settings = useQuery({ queryKey: ["settings"], queryFn: () => api.get<Settings>("/api/settings") });

  const q = useQuery({ queryKey: ["waste"], queryFn: () => api.get<WasteStatus>("/api/waste") });
  const d = q.data;
  const done = (s: WasteStatus) => {
    queryClient.setQueryData(["waste"], s);
    queryClient.invalidateQueries({ queryKey: ["dashboard"] });
    queryClient.invalidateQueries({ queryKey: ["calendar-events"] });
  };

  const add = useMutation({
    mutationFn: () => api.post<WasteStatus>("/api/waste", { kind, waste, quantity: parseImporto(qty), date: day, fir, company }),
    onSuccess: (s) => {
      done(s);
      setOpen(false);
      toast.show(kind === "scarico" ? "Ritiro registrato" : "Carico registrato");
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Errore"),
  });
  const remove = useMutation({
    mutationFn: (e: WasteEntry) => api.delete<WasteStatus>(`/api/waste/${e.id}`),
    onSuccess: (s) => {
      done(s);
      setToDelete(null);
      toast.show("Registrazione eliminata");
    },
    onError: (e) => toast.show(e instanceof Error ? e.message : "Errore", "error"),
  });

  const book = async (s: WasteStatus) => {
    try {
      await openWhatsApp(s.company_phone, pickupMessage(s.stock, s.company, settings.data));
    } catch {
      toast.show("WhatsApp non disponibile su questo dispositivo", "error");
    }
  };
  const saveContact = useMutation({
    mutationFn: (c: { company: string; phone: string; send: boolean }) => api.put<WasteStatus>("/api/waste/contact", { company: c.company.trim(), phone: c.phone.trim() }),
    onSuccess: (s, c) => {
      done(s);
      setContact(null);
      if (c.send) book(s);
      else toast.show("Numero della ditta salvato");
    },
    onError: (e) => setContactError(e instanceof Error ? e.message : "Errore"),
  });
  const editContact = (send: boolean) => {
    setContactError(null);
    setContact({ company: d?.company || "Ecologia de Vita", phone: d?.company_phone || "", send });
  };

  const printRegister = async () => {
    if (!d) return;
    setPrinting(true);
    try {
      await shareUsagePdf(registerHtml(d, pdfYear, settings.data), `Registro olio e filtri ${pdfYear ?? ""}`.trim());
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "PDF non generato", "error");
    } finally {
      setPrinting(false);
    }
  };
  const years = Array.from(new Set([new Date().getFullYear(), ...(d?.entries ?? []).map((e) => Number(e.date.slice(0, 4)))])).sort((a, b) => b - a);

  const start = (k: "carico" | "scarico") => {
    setKind(k);
    // al ritiro propone il rifiuto con più giacenza, al carico l'olio
    setWaste(k === "scarico" && d && d.stock.filtri > d.stock.olio ? "filtri" : "olio");
    setQty("");
    setDay(todayStr());
    setFir("");
    setCompany(d?.company || "Ecologia de Vita");
    setError(null);
    setOpen(true);
  };
  const submit = () => {
    const n = parseImporto(qty);
    if (isNaN(n) || n <= 0) return setError("Quantità non valida");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return setError("Data nel formato AAAA-MM-GG");
    setError(null);
    add.mutate();
  };
  const nextDays = d?.next_pickup ? Math.round((new Date(`${d.next_pickup}T00:00:00`).getTime() - new Date(`${todayStr()}T00:00:00`).getTime()) / 86400000) : null;

  return (
    <Screen testID="rifiuti-screen">
      <Header title="Olio e filtri" subtitle={`Registro carico/scarico · ${d?.company ?? "Ecologia de Vita"}`} onBack={() => safeBack(router)} />
      {q.isLoading ? (
        <LoadingView />
      ) : q.isError || !d ? (
        <ErrorBanner message="Registro non pronto: tocca Riprova" onRetry={() => q.refetch()} />
      ) : (
        <FlatList
          data={d.entries}
          keyExtractor={(e) => e.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm, paddingBottom: insets.bottom + 120 }}
          refreshControl={<RefreshControl refreshing={q.isRefetching} onRefresh={() => { q.refetch(); }} tintColor={colors.brandPrimary} />}
          ListHeaderComponent={
            <View style={{ gap: spacing.md, marginBottom: spacing.sm }}>
              <View style={styles.kpis}>
                {(["olio", "filtri"] as const).map((w) => (
                  <View key={w} style={styles.kpi} testID={`rifiuti-stock-${w}`}>
                    <Text style={styles.sub}>{LABEL[w]} in deposito</Text>
                    <Text style={styles.kpiValue}>
                      {String(d.stock[w]).replace(".", ",")} {UNIT[w]}
                    </Text>
                  </View>
                ))}
              </View>
              <Card testID="rifiuti-next">
                <View style={styles.head}>
                  <MaterialCommunityIcons name="truck-outline" size={26} color={nextDays !== null && nextDays <= 14 ? colors.warning : colors.brandPrimary} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.name}>{d.next_pickup ? `Prossimo ritiro verso il ${fmtDate(d.next_pickup)}` : "Nessun ritiro registrato"}</Text>
                    <Text style={styles.sub}>
                      {d.last_pickup ? `Ultimo ritiro ${fmtDate(d.last_pickup)} · circa ogni 4 mesi (2-3 l'anno)` : "Registra il primo ritiro per avere il promemoria in Home"}
                    </Text>
                  </View>
                </View>
                <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.sm }}>
                  <Button
                    label="Prenota su WhatsApp"
                    icon="whatsapp"
                    size="sm"
                    onPress={() => (d.company_phone ? book(d) : editContact(true))}
                    testID="rifiuti-whatsapp-button"
                    style={{ flex: 1 }}
                  />
                  <IconButton icon="phone-settings-outline" tone="brand" onPress={() => editContact(false)} testID="rifiuti-contact-edit" />
                </View>
                {d.company_phone ? <Text style={styles.sub}>WhatsApp: {d.company_phone}</Text> : null}
              </Card>
              <View style={{ flexDirection: "row", gap: spacing.sm }}>
                <Button label="Carico" icon="tray-arrow-down" variant="secondary" size="sm" onPress={() => start("carico")} testID="rifiuti-carico-button" style={{ flex: 1 }} />
                <Button label="Ritiro (scarico)" icon="truck-check-outline" size="sm" onPress={() => start("scarico")} testID="rifiuti-scarico-button" style={{ flex: 1 }} />
              </View>
              <Card style={{ gap: spacing.sm }} testID="rifiuti-pdf-card">
                <Text style={styles.name}>Registro in PDF per i controlli</Text>
                <View style={styles.chips}>
                  {years.map((y) => (
                    <Chip key={y} label={String(y)} selected={pdfYear === y} onPress={() => setPdfYear(y)} testID={`rifiuti-pdf-year-${y}`} />
                  ))}
                  <Chip label="Tutto" selected={pdfYear === null} onPress={() => setPdfYear(null)} testID="rifiuti-pdf-year-all" />
                </View>
                <Button label="Crea PDF del registro" icon="file-pdf-box" variant="secondary" size="sm" onPress={printRegister} loading={printing} disabled={!d.entries.length} testID="rifiuti-pdf-button" />
              </Card>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.row} testID={`rifiuti-entry-${item.id}`}>
              <MaterialCommunityIcons name={item.kind === "scarico" ? "truck-check-outline" : "tray-arrow-down"} size={22} color={item.kind === "scarico" ? colors.success : colors.brandPrimary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.name}>
                  {item.kind === "scarico" ? "Ritiro" : "Carico"} · {LABEL[item.waste]}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {[fmtDate(item.date), item.kind === "scarico" ? item.company : "", item.fir ? `FIR ${item.fir}` : ""].filter(Boolean).join(" · ")}
                </Text>
              </View>
              <Text style={styles.qty}>
                {item.kind === "scarico" ? "−" : "+"}
                {String(item.quantity).replace(".", ",")} {UNIT[item.waste]}
              </Text>
              <IconButton icon="close" tone="danger" onPress={() => setToDelete(item)} testID={`rifiuti-delete-${item.id}`} />
            </View>
          )}
          ListEmptyComponent={<EmptyState icon="oil" title="Registro vuoto" message="Registra i carichi di olio e filtri e i ritiri della ditta" testID="rifiuti-empty" />}
        />
      )}
      <FAB label="Registra" icon="plus" onPress={() => start("carico")} bottom={insets.bottom + 16} testID="rifiuti-add-fab" />

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="rifiuti-sheet">
            <Text style={styles.title}>{kind === "scarico" ? "Ritiro ditta" : "Carico in deposito"}</Text>
            <View style={styles.chips}>
              <Chip label="Carico" selected={kind === "carico"} onPress={() => setKind("carico")} testID="rifiuti-kind-carico" />
              <Chip label="Ritiro (scarico)" selected={kind === "scarico"} onPress={() => setKind("scarico")} testID="rifiuti-kind-scarico" />
            </View>
            <View style={styles.chips}>
              <Chip label="Olio (L)" selected={waste === "olio"} onPress={() => setWaste("olio")} testID="rifiuti-waste-olio" />
              <Chip label="Filtri (kg)" selected={waste === "filtri"} onPress={() => setWaste("filtri")} testID="rifiuti-waste-filtri" />
            </View>
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <View style={{ flex: 1 }}>
                <Input label={`Quantità (${UNIT[waste]})`} testID="rifiuti-input-qty" value={qty} onChangeText={(v) => { setQty(v); setError(null); }} keyboardType="decimal-pad" />
              </View>
              <View style={{ flex: 1 }}>
                <Input label="Data (AAAA-MM-GG)" testID="rifiuti-input-date" value={day} onChangeText={(v) => { setDay(v); setError(null); }} />
              </View>
            </View>
            {kind === "scarico" ? (
              <>
                <Input label="Ditta" testID="rifiuti-input-company" value={company} onChangeText={setCompany} />
                <Input label="N° formulario (FIR)" testID="rifiuti-input-fir" value={fir} onChangeText={setFir} autoCapitalize="characters" />
              </>
            ) : null}
            {error ? (
              <Text style={styles.error} testID="rifiuti-error">
                {error}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setOpen(false)} testID="rifiuti-cancel-button" style={{ flex: 1 }} />
              <Button label="Salva" icon="content-save" size="sm" onPress={submit} loading={add.isPending} testID="rifiuti-save-button" style={{ flex: 1 }} />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <Modal visible={!!contact} transparent animationType="fade" onRequestClose={() => setContact(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={16} style={styles.overlay}>
          <View style={[styles.panel, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]} testID="rifiuti-contact-sheet">
            <Text style={styles.title}>Contatto ditta</Text>
            <Text style={styles.sub}>Il numero WhatsApp viene salvato: la prossima volta prenoti con un tocco.</Text>
            <Input label="Ditta" testID="rifiuti-contact-company" value={contact?.company ?? ""} onChangeText={(v) => contact && setContact({ ...contact, company: v })} />
            <Input label="Numero WhatsApp" testID="rifiuti-contact-phone" value={contact?.phone ?? ""} onChangeText={(v) => { if (contact) setContact({ ...contact, phone: v }); setContactError(null); }} keyboardType="phone-pad" placeholder="Es. 333 1234567" />
            {contactError ? (
              <Text style={styles.error} testID="rifiuti-contact-error">
                {contactError}
              </Text>
            ) : null}
            <View style={{ flexDirection: "row", gap: spacing.md }}>
              <Button label="Annulla" variant="secondary" size="sm" onPress={() => setContact(null)} testID="rifiuti-contact-cancel" style={{ flex: 1 }} />
              <Button
                label={contact?.send ? "Salva e scrivi" : "Salva"}
                icon={contact?.send ? "whatsapp" : "content-save"}
                size="sm"
                onPress={() => {
                  if (!contact) return;
                  if (contact.phone.replace(/[^0-9]/g, "").length < 6) return setContactError("Inserisci un numero valido");
                  saveContact.mutate(contact);
                }}
                loading={saveContact.isPending}
                testID="rifiuti-contact-save"
                style={{ flex: 1 }}
              />
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare la registrazione?"
        message={toDelete ? `${toDelete.kind === "scarico" ? "Ritiro" : "Carico"} del ${fmtDate(toDelete.date)}` : ""}
        confirmLabel="Elimina"
        onConfirm={() => toDelete && remove.mutate(toDelete)}
        onCancel={() => setToDelete(null)}
        loading={remove.isPending}
      />
    </Screen>
  );
}

const useStyles = makeStyles((colors) => ({
  kpis: { flexDirection: "row", gap: spacing.sm },
  kpi: { flex: 1, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: spacing.md, gap: 2 },
  kpiValue: { color: colors.brandPrimary, fontFamily: fonts.displayBold, fontSize: 24 },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.sm },
  name: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  sub: { color: colors.muted, fontSize: fontSizes.sm },
  qty: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.65)", alignItems: "center", justifyContent: "center", padding: spacing.xl },
  panel: { width: "100%", maxWidth: 440, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  title: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  error: { color: colors.error, fontSize: fontSizes.sm },
}));
