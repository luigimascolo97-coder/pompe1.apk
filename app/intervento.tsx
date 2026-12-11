// Intervento sul campo: cliente al volo, pezzi presi dal furgone, importo. Chiudi o metti in sospeso in un tocco.
// Tutto resta sul telefono finché non salvi; senza rete il salvataggio va in coda e parte quando torna la connessione.

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { Image, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { api } from "@/src/lib/api";
import { eur, parseImporto, todayStr } from "@/src/lib/format";
import type { Customer, Job, Part, Vehicle } from "@/src/lib/types";
import { addRestock, getDraft, newDraft, saveDraft, type FieldDraft } from "@/src/local/field";
import { dropPhoto, getJobPhotos, keepPhoto, photoUri, setJobPhotos } from "@/src/local/photos";
import { rememberTractor, suggestTractors, tractorLabel, type Tractor } from "@/src/local/tractors";
import { PartPhotoButton, PhotoViewer } from "@/src/components/part-photo";
import { EstimateBox } from "@/src/components/estimate-box";
import { useLaborTypes } from "@/src/local/labor-types";
import { KindBadge, KindPicker } from "@/src/components/customer-kind";
import { PhotoSource, type PickedFile } from "@/src/components/photo-source";
import { safeBack } from "@/src/navigation";
import { Card, ConfirmDialog, Header, IconButton, Input, LoadingView, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

// lavorazioni scelte (le vecchie bozze avevano una sola voce)
const pickedLabor = (d: FieldDraft) => d.labor_items ?? (d.labor_type ? [{ id: d.labor_type, price: d.labor ?? "" }] : []);

export default function InterventoRoute() {
  return (
    <Protected>
      <Intervento />
    </Protected>
  );
}

function Intervento() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const toast = useToast();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const { job: jobParam } = useLocalSearchParams<{ job?: string }>();
  const [d, setD] = useState<FieldDraft | null>(null);
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState<"completato" | "in_sospeso" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [discard, setDiscard] = useState(false);
  const [tractors, setTractors] = useState<Tractor[]>([]);
  const [viewPhoto, setViewPhoto] = useState<string | null>(null);
  const [vehiclePicked, setVehiclePicked] = useState(false);
  const loaded = useRef(false);
  const closed = useRef(false);
  const laborTypes = useLaborTypes();

  const vehiclesQ = useQuery({ queryKey: ["vehicles"], queryFn: () => api.get<Vehicle[]>("/api/vehicles") });
  const van = vehiclesQ.data?.[0];
  const partsQ = useQuery({ queryKey: ["parts", "van", van?.id], queryFn: () => api.get<Part[]>(`/api/parts?warehouse=${van!.id}`), enabled: !!van });
  const customersQ = useQuery({ queryKey: ["customers"], queryFn: () => api.get<Customer[]>("/api/customers") });
  const jobQ = useQuery({ queryKey: ["job", jobParam], queryFn: () => api.get<Job>(`/api/jobs/${jobParam}`), enabled: !!jobParam });

  // bozza salvata sul telefono (o intervento ripreso da "In sospeso")
  useEffect(() => {
    if (loaded.current || (jobParam && !jobQ.data)) return;
    loaded.current = true;
    (async () => {
      const saved = await getDraft();
      const j = jobQ.data;
      if (j && saved?.job_id !== j.id) {
        const photos = await getJobPhotos(j.id);
        setD({ ...newDraft(), job_id: j.id, customer_id: j.customer_id, customer_name: j.customer_name, vehicle: j.vehicle, price: j.price ? String(j.price).replace(".", ",") : "", notes: j.notes, photos });
      } else setD(saved ?? newDraft());
      if ((j?.vehicle ?? saved?.vehicle ?? "").trim()) setVehiclePicked(true);
    })();
  }, [jobParam, jobQ.data]);
  useEffect(() => {
    if (d && !closed.current) void saveDraft(d); // dopo la chiusura la bozza non deve tornare
  }, [d]);

  // suggerimenti trattori mentre scrivi nel campo Mezzo (bastano 2 lettere)
  const vehicleText = d?.vehicle ?? "";
  useEffect(() => {
    let live = true;
    void (vehiclePicked ? Promise.resolve([]) : suggestTractors(vehicleText)).then((r) => live && setTractors(r));
    return () => {
      live = false;
    };
  }, [vehicleText, vehiclePicked]);

  const addPhoto = async (f: PickedFile) => {
    try {
      const uri = await keepPhoto(f.uri, "intervento");
      setD((cur) => (cur ? { ...cur, photos: [...(cur.photos ?? []), uri] } : cur));
    } catch (e) {
      toast.show(e instanceof Error ? e.message : "Foto non salvata", "error");
    }
  };
  const removePhoto = async (uri: string) => {
    setD((cur) => (cur ? { ...cur, photos: (cur.photos ?? []).filter((x) => x !== uri) } : cur));
    setViewPhoto(null);
    if (!d?.job_id) await dropPhoto(uri);
  };

  const set = (patch: Partial<FieldDraft>) => setD((cur) => (cur ? { ...cur, ...patch } : cur));
  const vanParts = useMemo(() => partsQ.data ?? [], [partsQ.data]);
  const picked = (id: string) => d?.parts.find((p) => p.part_id === id)?.quantity ?? 0;
  const results = useMemo(() => {
    const t = search.trim().toLowerCase();
    const list = t ? vanParts.filter((p) => [p.name, p.code, ...(p.alt_codes ?? []).map((a) => a.code)].some((f) => (f ?? "").toLowerCase().includes(t))) : vanParts;
    return list.filter((p) => p.quantity > 0).slice(0, t ? 12 : 6);
  }, [vanParts, search]);
  const custMatches = useMemo(() => {
    const t = (d?.customer_name ?? "").trim().toLowerCase();
    if (!t || d?.customer_id) return [];
    return (customersQ.data ?? []).filter((c) => [c.name, c.company].some((f) => (f ?? "").toLowerCase().includes(t))).slice(0, 5);
  }, [customersQ.data, d?.customer_name, d?.customer_id]);

  const addPart = (p: Part, delta: number) => {
    if (!d) return;
    const cur = picked(p.id);
    const next = Math.max(0, cur + delta);
    if (next > p.quantity) return toast.show(`Sul furgone ci sono solo ${p.quantity} pz`, "error");
    const others = d.parts.filter((x) => x.part_id !== p.id);
    set({ parts: next ? [...others, { part_id: p.id, name: p.name, code: p.code, quantity: next, unit_price: p.sale_price }] : others });
  };

  const finish = async (status: "completato" | "in_sospeso") => {
    if (!d) return;
    const name = d.customer_name.trim();
    if (!d.customer_id && !name) return setError("Scrivi il cliente o l'azienda agricola");
    const price = d.price.trim() ? parseImporto(d.price) : 0;
    if (isNaN(price) || price < 0) return setError("Importo non valido");
    setError(null);
    setBusy(status);
    try {
      // ogni passo salvato resta nella bozza: se qualcosa fallisce, riprovando non si creano doppioni
      let cur: FieldDraft = { ...d };
      const keep = async (patch: Partial<FieldDraft>) => {
        cur = { ...cur, ...patch };
        setD(cur);
        await saveDraft(cur);
      };
      if (!cur.customer_id) {
        const kind = cur.customer_kind ?? "piva";
        const body = kind === "piva" ? { name, kind, company: name, piva: (cur.customer_vat ?? "").trim() } : { name, kind };
        await keep({ customer_id: (await api.post<Customer>("/api/customers", body)).id });
      }
      const fields = { customer_id: cur.customer_id, vehicle: cur.vehicle.trim(), price, notes: cur.notes.trim() };
      const labName = pickedLabor(cur).map((p) => laborTypes.find((t) => t.id === p.id)?.name).filter(Boolean).join(" + ");
      const labDesc = labName ? `Intervento sul campo – ${labName}` : "Intervento sul campo";
      if (!cur.job_id) await keep({ job_id: (await api.post<Job>("/api/jobs", { ...fields, work_type: "esterno", description: labDesc, scheduled_date: todayStr() })).id });
      const jobId = cur.job_id!;
      await api.patch<Job>(`/api/jobs/${jobId}`, { ...fields, status, ...(labName ? { description: labDesc } : {}) });
      await setJobPhotos(jobId, cur.photos ?? []);
      await rememberTractor(cur.vehicle);
      const failed: string[] = [];
      for (const p of cur.parts) {
        try {
          await api.post<Job>(`/api/jobs/${jobId}/parts`, { part_id: p.part_id, quantity: p.quantity });
          await addRestock([p], name || cur.customer_name);
          await keep({ parts: cur.parts.filter((x) => x.part_id !== p.part_id) });
        } catch (e) {
          failed.push(`${p.name}: ${e instanceof Error ? e.message : "errore"}`);
        }
      }
      qc.invalidateQueries();
      if (failed.length) {
        // la bozza resta aperta con i pezzi non scaricati: correggi e riprova
        setError(`Pezzi non scaricati: ${failed.join("; ")}`);
        return;
      }
      closed.current = true;
      await saveDraft(null);
      toast.show(status === "completato" ? "Lavoro chiuso" : "Lavoro messo in sospeso");
      if (router.canDismiss()) router.dismissTo("/campo");
      else router.replace("/campo");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Salvataggio non riuscito");
    } finally {
      setBusy(null);
    }
  };

  if (!d) return <LoadingView label="Apro l'intervento…" />;
  const started = new Date(d.started_at);
  const oldParts = jobQ.data?.parts ?? [];
  const laborPicks = pickedLabor(d);
  const estimateLines = [
    ...oldParts.map((p) => ({ name: p.name, quantity: p.quantity, unit: p.unit_price || 0 })),
    ...d.parts.map((p) => ({ name: p.name, quantity: p.quantity, unit: p.unit_price ?? vanParts.find((x) => x.id === p.part_id)?.sale_price ?? 0 })),
  ];

  return (
    <Screen testID="intervento-screen">
      <Header
        title={d.job_id ? "Riprendi intervento" : "Intervento sul campo"}
        subtitle={`Iniziato alle ${started.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`}
        onBack={() => safeBack(router)}
        right={<IconButton icon="delete-outline" onPress={() => setDiscard(true)} testID="intervento-discard" tone="danger" />}
      />
      <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} bottomOffset={40} keyboardShouldPersistTaps="handled">
        <View style={styles.wide}>
          {/* Cliente */}
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.section}>Cliente / azienda agricola</Text>
            <Input
              value={d.customer_name}
              onChangeText={(v) => set({ customer_name: v, customer_id: undefined })}
              placeholder="Scrivi il nome (es. Az. Agricola Rossi)"
              right={d.customer_id ? <MaterialCommunityIcons name="check-circle" size={22} color={colors.success} /> : undefined}
              testID="intervento-customer"
            />
            {custMatches.length ? (
              <View style={styles.chips}>
                {custMatches.map((c) => (
                  <Pressable key={c.id} onPress={() => set({ customer_id: c.id, customer_name: c.name })} style={styles.chip} testID={`intervento-customer-${c.id}`}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={styles.chipText}>{c.name}</Text>
                      <KindBadge kind={c.kind} />
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {!d.customer_id && d.customer_name.trim() ? (
              <View style={{ gap: spacing.sm }}>
                <Text style={styles.sub}>{custMatches.length ? "Oppure tocca un cliente qui sopra. " : ""}Nuovo cliente: lo aggiungo in rubrica alla chiusura. È un&apos;azienda o un privato?</Text>
                <KindPicker value={d.customer_kind ?? "piva"} onChange={(k) => set({ customer_kind: k })} testID="intervento-kind" />
                {(d.customer_kind ?? "piva") === "piva" ? (
                  <Input value={d.customer_vat ?? ""} onChangeText={(v) => set({ customer_vat: v })} keyboardType="number-pad" placeholder="Partita IVA (facoltativa)" testID="intervento-piva" />
                ) : null}
              </View>
            ) : d.customer_id ? (
              <View style={{ flexDirection: "row" }}>
                <KindBadge kind={(customersQ.data ?? []).find((c) => c.id === d.customer_id)?.kind} testID="intervento-customer-kind" />
              </View>
            ) : null}
            <Input value={d.vehicle} onChangeText={(v) => { setVehiclePicked(false); set({ vehicle: v }); }} placeholder="Mezzo (es. Fiat 880, Landini, Same…)" testID="intervento-vehicle" />
            {tractors.length ? (
              <View style={styles.chips}>
                {tractors.map((t) => (
                  <Pressable key={t.id} onPress={() => { setVehiclePicked(true); set({ vehicle: tractorLabel(t) }); }} style={styles.chip} testID={`intervento-tractor-${t.id}`}>
                    <Text style={styles.chipText}>{tractorLabel(t)}</Text>
                    {t.pump ? <Text style={styles.sub}>{t.pump}</Text> : null}
                  </Pressable>
                ))}
              </View>
            ) : null}
          </Card>

          {/* Pezzi dal furgone */}
          <Card style={{ gap: spacing.sm }}>
            <Text style={styles.section}>Pezzi presi dal furgone {van ? `(${van.name})` : ""}</Text>
            {oldParts.length ? <Text style={styles.sub}>Già registrati: {oldParts.map((p) => `${p.quantity}× ${p.name}`).join(", ")}</Text> : null}
            {d.parts.map((p) => {
              const part = vanParts.find((x) => x.id === p.part_id);
              return (
                <View key={p.part_id} style={styles.pickedRow} testID={`intervento-picked-${p.part_id}`}>
                  <PartPhotoButton part={{ id: p.part_id, code: p.code, name: p.name, alt_codes: part?.alt_codes }} size="lg" />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.partName}>{p.name}</Text>
                    <Text style={styles.sub}>
                      {p.code ? `${p.code} · ` : ""}
                      {eur(p.unit_price ?? part?.sale_price ?? 0)} cad.
                    </Text>
                    <PartPhotoButton part={{ id: p.part_id, code: p.code, name: p.name, alt_codes: part?.alt_codes }} variant="pill" />
                  </View>
                  <IconButton icon="minus" onPress={() => part && addPart(part, -1)} testID={`intervento-minus-${p.part_id}`} />
                  <Text style={styles.qty}>{p.quantity}</Text>
                  <IconButton icon="plus" onPress={() => part && addPart(part, 1)} testID={`intervento-plus-${p.part_id}`} tone="brand" />
                </View>
              );
            })}
            <Input value={search} onChangeText={setSearch} placeholder="Cerca pompa, iniettore, guarnizione, raccordo, filtro…" returnKeyType="search" testID="intervento-part-search" />
            {!van ? (
              <Text style={styles.sub}>Aggiungi il furgone in Flotta per vedere la sua merce.</Text>
            ) : partsQ.isLoading ? (
              <Text style={styles.sub}>Carico la merce del furgone…</Text>
            ) : results.length === 0 ? (
              <Text style={styles.sub}>{search ? "Nessun pezzo trovato sul furgone" : "Furgone vuoto"}</Text>
            ) : (
              results.map((p) => (
                <Pressable key={p.id} onPress={() => addPart(p, 1)} style={({ pressed }) => [styles.resultRow, pressed && { opacity: 0.7 }]} testID={`intervento-add-${p.id}`}>
                  <PartPhotoButton part={p} size="lg" />
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={styles.partName}>{p.name}</Text>
                    <Text style={styles.sub}>
                      {p.code ? `${p.code} · ` : ""}sul furgone {p.quantity - picked(p.id)} pz · {eur(p.sale_price)}
                    </Text>
                    <PartPhotoButton part={p} variant="pill" />
                  </View>
                  <View style={[styles.addBtn, { backgroundColor: colors.brandPrimary }]}>
                    <MaterialCommunityIcons name="plus" size={28} color={colors.onBrandPrimary} />
                  </View>
                </Pressable>
              ))
            )}
          </Card>

          {/* Foto dell'intervento */}
          <Card style={{ gap: spacing.sm }} testID="intervento-photos">
            <Text style={styles.section}>Foto dell&apos;intervento ({d.photos?.length ?? 0})</Text>
            <Text style={styles.sub}>Mezzo, targa/matricola, pompa o iniettori revisionati: restano sul telefono, collegate a questo lavoro.</Text>
            {d.photos?.length ? (
              <View style={styles.chips}>
                {d.photos.map((u, i) => (
                  <Pressable key={u} onPress={() => setViewPhoto(u)} testID={`intervento-photo-${i}`}>
                    <Image source={{ uri: photoUri(u) ?? u }} style={styles.photo} />
                  </Pressable>
                ))}
              </View>
            ) : null}
            <PhotoSource onPick={addPhoto} reason="Fotografa il mezzo e i pezzi dell'intervento" prefix="intervento-photo" />
          </Card>

          {/* Importo e note */}
          <Card style={{ gap: spacing.sm }}>
            <EstimateBox
              picks={laborPicks}
              lines={estimateLines}
              onChange={(labor_items) => set({ labor_items, labor_type: null, labor: undefined })}
              onUse={(v) => {
                set({ price: v });
                toast.show("Importo consigliato inserito");
              }}
            />
            <Text style={styles.section}>Importo del lavoro (€)</Text>
            <Input value={d.price} onChangeText={(v) => set({ price: v })} keyboardType="decimal-pad" placeholder="0,00" style={{ height: 56 }} testID="intervento-price" />
            <Input value={d.notes} onChangeText={(v) => set({ notes: v })} placeholder="Note (cosa manca, prova da fare…)" multiline testID="intervento-notes" />
          </Card>

          {error ? (
            <Text style={[styles.sub, { color: colors.error }]} testID="intervento-error">
              {error}
            </Text>
          ) : null}
          <View style={styles.actions}>
            <Pressable onPress={() => finish("in_sospeso")} disabled={!!busy} style={[styles.bigBtn, { backgroundColor: colors.warning }]} testID="intervento-suspend">
              <MaterialCommunityIcons name="pause-circle-outline" size={30} color={colors.onBrandPrimary} />
              <Text style={[styles.bigBtnText, { color: colors.onBrandPrimary }]}>{busy === "in_sospeso" ? "Salvo…" : "In sospeso"}</Text>
            </Pressable>
            <Pressable onPress={() => finish("completato")} disabled={!!busy} style={[styles.bigBtn, { backgroundColor: colors.success }]} testID="intervento-close">
              <MaterialCommunityIcons name="check-circle-outline" size={30} color={colors.onBrandPrimary} />
              <Text style={[styles.bigBtnText, { color: colors.onBrandPrimary }]}>{busy === "completato" ? "Salvo…" : "Chiudi lavoro"}</Text>
            </Pressable>
          </View>
          <Text style={styles.sub}>I pezzi usati vanno nella lista &quot;Da rimettere nel furgone&quot;.</Text>
        </View>
      </KeyboardAwareScrollView>
      <PhotoViewer uri={photoUri(viewPhoto)} title="Foto intervento" onClose={() => setViewPhoto(null)}>
        <Card onPress={() => viewPhoto && void removePhoto(viewPhoto)} testID="intervento-photo-remove">
          <Text style={[styles.partName, { textAlign: "center", color: colors.error }]}>Elimina foto</Text>
        </Card>
      </PhotoViewer>
      <ConfirmDialog
        visible={discard}
        title="Annullare l'intervento?"
        message="Cliente, pezzi e importo scritti qui vengono cancellati (il furgone non cambia)."
        confirmLabel="Annulla intervento"
        onConfirm={async () => {
          closed.current = true;
          await saveDraft(null);
          setDiscard(false);
          safeBack(router);
        }}
        onCancel={() => setDiscard(false)}
      />
    </Screen>
  );
}

const useStyles = makeStyles((c) => ({
  content: { padding: spacing.lg },
  wide: { width: "100%", maxWidth: 760, alignSelf: "center", gap: spacing.md },
  section: { fontFamily: fonts.displaySemi, fontSize: fontSizes.lg, color: c.onSurface },
  sub: { color: c.muted, fontSize: fontSizes.sm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  photo: { width: 96, height: 96, borderRadius: radius.md },
  chip: { minHeight: 44, paddingHorizontal: spacing.md, borderRadius: radius.pill, backgroundColor: c.surfaceTertiary, justifyContent: "center" },
  chipText: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  pickedRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 4, borderBottomWidth: 1, borderBottomColor: c.divider },
  partName: { color: c.onSurface, fontSize: fontSizes.base, fontWeight: "700" },
  qty: { minWidth: 32, textAlign: "center", fontFamily: fonts.displayBold, fontSize: 22, color: c.onSurface },
  resultRow: { flexDirection: "row", alignItems: "center", gap: spacing.md, minHeight: 64, paddingVertical: 6 },
  addBtn: { width: 56, height: 56, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: spacing.md },
  bigBtn: { flex: 1, minHeight: 72, borderRadius: radius.lg, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: spacing.sm },
  bigBtnText: { fontFamily: fonts.displayBold, fontSize: 20 },
}));
