// Diesel AI (Google Gemini, diretto dal telefono): conversazioni salvate sul telefono, memoria permanente, foto di codici errore e guasti.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { Image } from "expo-image";
import * as ImagePicker from "expo-image-picker";
import * as Speech from "expo-speech";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Linking, Modal, PanResponder, Platform, Pressable, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { KeepAwake } from "@/src/components/keep-awake";
import { lab } from "@/src/lib/lab";
import { openDrawer } from "@/src/components/app-drawer";
import { GeminiModelPicker } from "@/src/components/gemini-model-picker";
import { usePrefs } from "@/src/lib/prefs";
import { KeyboardStickyView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected } from "@/src/lib/auth";
import { storage } from "@/src/utils/storage";
import { usesNativeTabs } from "@/src/navigation";
import { streamAiChat, type AiMessage } from "@/src/lib/ai-stream";
import { createThread, decideActions, geminiModel, deleteMemory, deleteThread, getMessages, listMemory, listThreads } from "@/src/lib/gemini";
import { useDictation } from "@/src/lib/use-dictation";
import { AiMarkdown } from "@/src/components/ai-markdown";
import { Button, Chip, ConfirmDialog, Header, IconButton, MaterialCommunityIcons } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

interface Thread {
  id: string;
  title: string;
  last: string;
  updated_at: string;
}
interface Memory {
  id: string;
  text: string;
}
type Shown = AiMessage & { pending?: boolean; localImage?: string; localImages?: string[] };
type Att = { uri: string; fileName?: string | null; mimeType?: string | null };
const maxPhotos = () => lab<number>("maxPhotos") || 5; // Lab: foto per invio

const SUGGESTIONS = [
  { icon: "weather-sunny", text: "Buongiorno, cosa c'è da fare oggi?" },
  { icon: "car-wrench", text: "Deciframi un codice errore della centralina: " },
  { icon: "camera-outline", text: "Ti mando la foto della targhetta: dimmi cosa è " },
  { icon: "engine-outline", text: "Diagnosi: la pompa d'iniezione ha questo sintomo: " },
  { icon: "file-document-outline", text: "Ti mando la fattura: carica gli articoli in Officina e confronta i prezzi " },
  { icon: "clipboard-check-outline", text: "Controlla il magazzino: scorte sotto il minimo e prezzi di vendita sotto l'acquisto" },
  { icon: "gas-station", text: "Analizza rifornimenti e costi dei mezzi di quest'anno: consumi, €/litro e voci strane" },
  { icon: "chart-line", text: "Dammi 3 consigli per far rendere di più l'officina questo mese" },
];

const LAST_THREAD = "ai_last_thread";

// testo da leggere ad alta voce: senza markdown, link e fonti
function speakable(t: string): string {
  return t
    .split(/\n\s*(FONTI|Fonti)\s*:?/)[0]
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\*\*/g, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/#+\s/g, "")
    .replace(/\n{2,}/g, ". ")
    .slice(0, 1500);
}

export default function AiTabRoute() {
  return (
    <Protected>
      <AiTab />
    </Protected>
  );
}

function AiTab() {
  const styles = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  // con la tastiera aperta la barra delle schede resta sotto: la compensa
  const tabBar = usesNativeTabs ? 0 : Platform.OS === "web" ? 64 : 49 + insets.bottom;
  const toast = useToast();
  const queryClient = useQueryClient();
  const listRef = useRef<FlatList<Shown>>(null);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [msgs, setMsgs] = useState<Shown[]>([]);
  const [text, setText] = useState("");
  // fino a 5 foto per invio (oppure un documento PDF)
  const [atts, setAtts] = useState<Att[]>([]);
  const image = atts[0] ?? null;
  const setImage = (x: Att | null) => setAtts(x ? [x] : []);
  // scorrimento: freccia "ultimo messaggio" e cursore laterale trascinabile
  const [scroll, setScroll] = useState({ y: 0, h: 1, view: 1 });
  const atBottom = scroll.y + scroll.view >= scroll.h - 80;
  const scrollRef = useRef(scroll);
  scrollRef.current = scroll;
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    setScroll({ y: contentOffset.y, h: contentSize.height, view: layoutMeasurement.height });
  };
  const dragStart = useRef(0);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        dragStart.current = scrollRef.current.y;
      },
      onPanResponderMove: (_e, g) => {
        const { h, view } = scrollRef.current;
        const track = Math.max(1, view - Math.max(40, (view * view) / h));
        const y = Math.max(0, Math.min(h - view, dragStart.current + (g.dy / track) * (h - view)));
        listRef.current?.scrollToOffset({ offset: y, animated: false });
      },
    }),
  ).current;
  const [skipped, setSkipped] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [memoryOpen, setMemoryOpen] = useState(false);
  const [modelOpen, setModelOpen] = useState(false);
  usePrefs();
  const modelName = geminiModel().replace(/^gemini-/, "Gemini ");
  const [toDelete, setToDelete] = useState<Thread | null>(null);
  const abort = useRef<AbortController | null>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const voiceRef = useRef({ voiceOn, handsFree });
  voiceRef.current = { voiceOn, handsFree };
  const sendRef = useRef<(t: string) => void>(() => {});
  const dict = useDictation((t) => sendRef.current(t));
  const dictStart = useRef(dict.start);
  dictStart.current = dict.start;

  useEffect(() => {
    (async () => {
      setVoiceOn(!!(await storage.getItem<boolean>("ai_voice_on", false)));
      setHandsFree(!!(await storage.getItem<boolean>("ai_hands_free", false)));
    })();
    return () => {
      Speech.stop();
    };
  }, []);
  const toggleVoice = () => {
    const v = !voiceOn;
    setVoiceOn(v);
    storage.setItem("ai_voice_on", v);
    if (!v) {
      Speech.stop();
      setSpeaking(false);
      setHandsFree(false);
      storage.setItem("ai_hands_free", false);
    }
    toast.show(v ? "Risposte a voce attive" : "Risposte a voce spente");
  };
  const toggleHands = () => {
    const h = !handsFree;
    setHandsFree(h);
    storage.setItem("ai_hands_free", h);
    if (h && !voiceOn) {
      setVoiceOn(true);
      storage.setItem("ai_voice_on", true);
    }
    toast.show(h ? "Mani libere: dopo ogni risposta ti ascolto di nuovo" : "Mani libere spento");
  };
  const speak = (t: string) => {
    Speech.stop();
    setSpeaking(true);
    const after = () => {
      setSpeaking(false);
      if (voiceRef.current.handsFree) setTimeout(() => dictStart.current(), 300);
    };
    Speech.speak(speakable(t), { language: "it-IT", rate: 1.02, onDone: after, onStopped: () => setSpeaking(false), onError: () => setSpeaking(false) });
  };

  const threadsQ = useQuery({ queryKey: ["ai-threads"], queryFn: () => listThreads() as Promise<Thread[]> });
  const memoryQ = useQuery({ queryKey: ["ai-memory"], queryFn: () => listMemory() as Promise<Memory[]>, enabled: memoryOpen });

  const openThread = useCallback(async (id: string) => {
    abort.current?.abort();
    setBusy(false);
    setStatus(null);
    setThreadId(id);
    setHistoryOpen(false);
    try {
      if (!(await listThreads()).some((t) => t.id === id)) throw new Error("conversazione non trovata");
      setMsgs(await getMessages(id));
      await storage.setItem(LAST_THREAD, id);
    } catch {
      setThreadId(null);
      setMsgs([]);
    }
  }, []);

  // all'apertura riprende l'ultima conversazione
  useEffect(() => {
    (async () => {
      const last = await storage.getItem<string | null>(LAST_THREAD, null);
      if (last) openThread(last);
    })();
  }, [openThread]);

  const newThread = () => {
    abort.current?.abort();
    setThreadId(null);
    setMsgs([]);
    setStatus(null);
    setBusy(false);
    setHistoryOpen(false);
  };

  const delThread = useMutation({
    mutationFn: (id: string) => deleteThread(id),
    onSuccess: (_d, id) => {
      queryClient.invalidateQueries({ queryKey: ["ai-threads"] });
      if (id === threadId) newThread();
      toast.show("Conversazione eliminata");
    },
  });
  const delMemory = useMutation({
    mutationFn: (id: string) => deleteMemory(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ai-memory"] }),
  });

  const pickImage = async (camera: boolean) => {
    if (camera) {
      const perm = await ImagePicker.getCameraPermissionsAsync();
      if (!perm.granted) {
        const req = perm.canAskAgain ? await ImagePicker.requestCameraPermissionsAsync() : perm;
        if (!req.granted) {
          toast.show("Fotocamera non consentita: attivala nelle impostazioni");
          if (!req.canAskAgain) Linking.openSettings();
          return;
        }
      }
    }
    const photos = atts.filter((a) => (a.mimeType || "image/jpeg").startsWith("image/"));
    const room = maxPhotos() - photos.length;
    if (room <= 0) return void toast.show(`Massimo ${maxPhotos()} foto per invio`);
    const r = camera
      ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: lab<number>("photoQuality") || 0.5 })
      : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: lab<number>("photoQuality") || 0.5, allowsMultipleSelection: room > 1, selectionLimit: room });
    if (!r.canceled && r.assets.length) setAtts([...photos, ...r.assets.slice(0, room)]);
  };
  // fattura / DDT in PDF (o foto) dal telefono
  const pickDoc = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], copyToCacheDirectory: true });
    if (!r.canceled && r.assets[0]) setImage({ uri: r.assets[0].uri, fileName: r.assets[0].name, mimeType: r.assets[0].mimeType || (r.assets[0].name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg") });
  };
  const isPdf = !!image && !(image.mimeType || "image/jpeg").startsWith("image/");

  const send = async (raw?: string) => {
    const body = (raw ?? text).trim();
    if ((!body && !image) || busy) return;
    let tid = threadId;
    setBusy(true);
    setStatus(null);
    try {
      if (!tid) {
        const t = await createThread();
        tid = t.id;
        setThreadId(t.id);
        await storage.setItem(LAST_THREAD, t.id);
      }
      const img = image;
      const list = isPdf ? atts.slice(0, 1) : atts.slice(0, maxPhotos());
      const now = new Date().toISOString();
      setMsgs((m) => [
        ...m,
        { id: `u-${now}`, role: "user", content: body || (isPdf ? `Documento: ${img?.fileName ?? "PDF"}` : "Guarda questa foto"), has_image: !!img && !isPdf, tools: [], created_at: now, pending: true, localImage: isPdf ? undefined : img?.uri, localImages: !isPdf && list.length > 1 ? list.map((a) => a.uri) : undefined },
        { id: `a-${now}`, role: "assistant", content: "", has_image: false, tools: [], created_at: now, pending: true },
      ]);
      setText("");
      setImage(null);
      const ctrl = new AbortController();
      abort.current = ctrl;
      await streamAiChat(
        tid,
        body,
        list.map((a) => ({ uri: a.uri, name: a.fileName || "foto.jpg", mimeType: a.mimeType || "image/jpeg" })),
        (e) => {
          if (e.type === "delta") {
            setStatus(null);
            setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, content: x.content + e.text } : x)));
          } else if (e.type === "status") setStatus(e.text);
          else if (e.type === "actions") {
            setMsgs((m) => m.map((x, i) => (i === m.length - 1 ? { ...x, actions: e.actions, actions_status: "pending" } : x)));
          } else if (e.type === "done") {
            setMsgs((m) => [
              ...m.slice(0, -2).map((x) => (e.message.actions_status === "pending" && x.actions_status === "pending" ? { ...x, actions_status: "cancelled" as const } : x)),
              { ...e.user, localImage: e.user.image ?? m[m.length - 2]?.localImage, localImages: e.user.images ?? m[m.length - 2]?.localImages },
              e.message,
            ]);
            if (e.message.tools.some((t) => t.tool === "ricorda")) queryClient.invalidateQueries({ queryKey: ["ai-memory"] });
            if (voiceRef.current.voiceOn) speak(e.message.content + (e.message.actions_status === "pending" ? " Dimmi sì per confermare o no per annullare." : ""));
          }
        },
        ctrl.signal,
      );
      queryClient.invalidateQueries({ queryKey: ["ai-threads"] });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") {
        const msg = err instanceof Error ? err.message : "Errore";
        setMsgs((m) => m.map((x, i) => (i === m.length - 1 && x.role === "assistant" && x.pending ? { ...x, content: x.content || `⚠️ ${msg}`, pending: false } : x)));
      }
    } finally {
      setBusy(false);
      setStatus(null);
    }
  };

  const [acting, setActing] = useState<string | null>(null);
  // l'unico modo in cui Diesel AI modifica i dati: anteprima + tasto Conferma (le righe escluse non vengono applicate)
  const decide = async (mid: string, confirm: boolean) => {
    if (!threadId) return;
    setActing(mid);
    try {
      const m = msgs.find((x) => x.id === mid);
      const chosen = (m?.actions ?? []).filter((a) => !skipped[a.id]).map((a) => a.id);
      if (confirm && !chosen.length) return void toast.show("Nessuna operazione scelta", "error");
      const r = await decideActions(threadId, mid, confirm, chosen);
      setMsgs(await getMessages(threadId));
      if (confirm) queryClient.invalidateQueries();
      const okN = r.results.filter((x) => x.ok).length;
      const msg = confirm ? `Fatto: ${okN} su ${r.results.length} operazioni eseguite` : "Operazioni annullate";
      toast.show(msg, confirm && okN < r.results.length ? "error" : undefined);
      if (voiceRef.current.voiceOn) speak(confirm ? r.results.map((x) => x.message).join(". ") : msg);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Errore", "error");
    } finally {
      setActing(null);
    }
  };
  const pendingMsg = [...msgs].reverse().find((m) => m.actions_status === "pending" && !m.id.startsWith("a-"));

  sendRef.current = (t: string) => {
    const said = t.trim().toLowerCase().replace(/[.!?,]/g, "");
    if (pendingMsg && /^(sì|si|conferma|confermo|ok|va bene|procedi|vai)( grazie)?$/.test(said)) return void decide(pendingMsg.id, true);
    if (pendingMsg && /^(no|annulla|lascia stare|niente)( grazie)?$/.test(said)) return void decide(pendingMsg.id, false);
    if (/^(basta|stop|fermati|fine)\b/i.test(t.trim())) {
      setHandsFree(false);
      storage.setItem("ai_hands_free", false);
      toast.show("Mani libere spento");
      return;
    }
    send(t);
  };
  const listening = dict.phase === "listening";

  // aperta dal microfono flottante: inizia subito ad ascoltare
  const { voice } = useLocalSearchParams<{ voice?: string }>();
  const router = useRouter();
  useEffect(() => {
    if (voice === "1") {
      router.setParams({ voice: undefined });
      setTimeout(() => dictStart.current(), 400);
    }
  }, [voice, router]);

  const currentTitle = threadsQ.data?.find((t) => t.id === threadId)?.title;

  const renderItem = ({ item }: { item: Shown }) => {
    const mine = item.role === "user";
    const thinking = !mine && item.pending && !item.content;
    return (
      <View style={[styles.bubbleRow, mine ? { justifyContent: "flex-end" } : null]} testID={`ai-msg-${item.role}`}>
        {!mine ? (
          <View style={[styles.avatar, { backgroundColor: colors.brandPrimary }]}>
            <MaterialCommunityIcons name="robot-happy" size={18} color={colors.onBrandPrimary} />
          </View>
        ) : null}
        <View style={[styles.bubble, mine ? { backgroundColor: colors.brandPrimary, borderBottomRightRadius: 4 } : { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, borderWidth: 1, borderBottomLeftRadius: 4 }]}>
          {(item.localImages ?? item.images)?.length ? (
            <View style={styles.photoGrid}>
              {(item.localImages ?? item.images)!.map((u, i) => (
                <Image key={u} source={{ uri: u }} recyclingKey={u} style={styles.photoSmall} contentFit="cover" accessibilityLabel={`Foto ${i + 1}`} />
              ))}
            </View>
          ) : item.localImage || item.image ? (
            <Image source={{ uri: item.localImage ?? item.image }} recyclingKey={item.localImage ?? item.image} style={styles.photo} contentFit="contain" />
          ) : null}
          {thinking ? (
            <View style={styles.thinking} testID="ai-thinking">
              <ActivityIndicator size="small" color={colors.brandPrimary} />
              <Text style={styles.statusText}>{status ?? "Sto pensando…"}</Text>
            </View>
          ) : mine ? (
            <Text style={[styles.mineText, { color: colors.onBrandPrimary }]} selectable>
              {item.content}
            </Text>
          ) : (
            <>
              <AiMarkdown text={item.content} />
              {item.pending && status ? <Text style={styles.statusText}>{status}</Text> : null}
              {item.choices?.length && !item.pending && item.id === msgs[msgs.length - 1]?.id ? (
                <View style={styles.choices} testID="ai-choices">
                  {item.choices.map((c) => (
                    <Chip key={c} label={c} selected={false} onPress={() => void send(c)} testID={`ai-choice-${c}`} />
                  ))}
                </View>
              ) : null}
              {item.actions?.length ? (
                <View style={[styles.actionsCard, { borderColor: item.actions_status === "pending" ? colors.brandPrimary : colors.border }]} testID="ai-actions-card">
                  <Text style={styles.actionsTitle}>
                    {item.actions_status === "done" ? "Operazioni eseguite" : item.actions_status === "cancelled" ? "Operazioni annullate" : "Da confermare · niente è stato ancora salvato"}
                  </Text>
                  {item.actions_status === "pending" && !item.pending ? <Text style={styles.statusText}>Tocca una riga per escluderla, poi premi Conferma.</Text> : null}
                  {item.actions.map((a) => {
                    const res = item.action_results?.find((r) => r.id === a.id);
                    const open = item.actions_status === "pending" && !item.pending;
                    const off = !!skipped[a.id];
                    return (
                      <Pressable
                        key={a.id}
                        style={styles.actionRow}
                        disabled={!open}
                        onPress={() => setSkipped((x) => ({ ...x, [a.id]: !x[a.id] }))}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: !off }}
                        testID={`ai-action-${a.type}`}
                      >
                        <MaterialCommunityIcons
                          name={res ? (res.ok ? "check-circle" : "alert-circle") : item.actions_status === "cancelled" ? "close-circle-outline" : open ? (off ? "checkbox-blank-outline" : "checkbox-marked") : "circle-outline"}
                          size={18}
                          color={res ? (res.ok ? colors.success : colors.error) : colors.muted}
                        />
                        <Text style={[styles.suggText, { fontSize: fontSizes.sm }, off && open ? { textDecorationLine: "line-through", color: colors.muted } : null]}>{res ? `${a.summary} — ${res.message}` : a.summary}</Text>
                      </Pressable>
                    );
                  })}
                  {item.actions_status === "pending" && !item.pending ? (
                    <View style={{ flexDirection: "row", gap: spacing.sm }}>
                      <Button label="Annulla" variant="secondary" size="sm" onPress={() => decide(item.id, false)} disabled={!!acting} testID="ai-actions-cancel" style={{ flex: 1 }} />
                      <Button label="Conferma e applica" icon="check" size="sm" onPress={() => decide(item.id, true)} loading={acting === item.id} testID="ai-actions-confirm" style={{ flex: 1 }} />
                    </View>
                  ) : null}
                </View>
              ) : null}
              {item.tools?.length ? (
                <View style={styles.toolRow}>
                  {item.tools.map((t, i) => (
                    <View key={i} style={[styles.toolChip, { borderColor: colors.border }]}>
                      <MaterialCommunityIcons name={t.tool === "ricorda" ? "brain" : t.tool === "storico_guasti" ? "history" : t.tool === "modifica_dati" ? "pencil-outline" : "web"} size={12} color={colors.muted} />
                      <Text style={styles.toolText} numberOfLines={1}>
                        {t.tool === "ricorda" ? "Ricordato" : t.tool === "storico_guasti" ? "Storico guasti" : t.tool === "modifica_dati" ? "Operazioni" : "Cercato online"}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </>
          )}
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.screen, { backgroundColor: colors.surface }]} testID="ai-screen">
      <KeepAwake />
      <Header
        onMenu={openDrawer}
        title="Diesel AI"
        subtitle={`${modelName} ▾${currentTitle && threadId ? ` · ${currentTitle.slice(0, 22)}${currentTitle.length > 22 ? "…" : ""}` : ""}`}
        onTitlePress={() => setModelOpen(true)}
        right={
          <View style={{ flexDirection: "row" }}>
            <IconButton icon={voiceOn ? "volume-high" : "volume-off"} tone={voiceOn ? "brand" : undefined} onPress={toggleVoice} testID="ai-voice-toggle" />
            <IconButton icon="hand-back-right-outline" tone={handsFree ? "brand" : undefined} onPress={toggleHands} testID="ai-handsfree-toggle" />
            <IconButton icon="brain" onPress={() => setMemoryOpen(true)} testID="ai-memory-button" />
            <IconButton icon="history" onPress={() => setHistoryOpen(true)} testID="ai-history-button" />
            <IconButton icon="square-edit-outline" tone="brand" onPress={newThread} testID="ai-new-button" />
          </View>
        }
      />
      <View style={{ flex: 1 }}>
      <FlatList
        ref={listRef}
        data={msgs}
        keyExtractor={(m) => m.id}
        renderItem={renderItem}
        contentContainerStyle={{ padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl, flexGrow: 1 }}
        onContentSizeChange={() => {
          if (!atBottom) return;
          listRef.current?.scrollToEnd({ animated: false });
          setTimeout(() => listRef.current?.scrollToEnd({ animated: false }), 120); // elementi misurati in ritardo
        }}
        onScroll={onScroll}
        scrollEventThrottle={32}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS !== "web"}
        windowSize={7}
        initialNumToRender={Math.min(Math.max(msgs.length, 12), 40)}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        ListEmptyComponent={
          <View style={styles.empty} testID="ai-empty">
            <View style={[styles.hero, { backgroundColor: colors.brandPrimary }]}>
              <MaterialCommunityIcons name="robot-happy" size={40} color={colors.onBrandPrimary} />
            </View>
            <Text style={styles.heroTitle}>Ciao, sono Diesel AI</Text>
            <Text style={styles.heroSub}>
              Funziono con Google Gemini: decifro i codici errore (anche da foto dello strumento di diagnosi), ti aiuto nella diagnosi di pompe e iniettori e ricordo quello che mi insegni (scrivi &quot;ricorda che…&quot;). Serve internet e la chiave Gemini in Impostazioni.
            </Text>
            <View style={{ gap: spacing.sm, alignSelf: "stretch" }}>
              {SUGGESTIONS.map((s, i) => (
                <Pressable
                  key={s.text}
                  style={({ pressed }) => [styles.sugg, { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceTertiary : colors.surfaceSecondary }]}
                  onPress={() => (s.text.endsWith(" ") ? setText(s.text) : send(s.text))}
                  testID={`ai-suggestion-${i}`}
                >
                  <MaterialCommunityIcons name={s.icon as never} size={20} color={colors.brandPrimary} />
                  <Text style={styles.suggText}>{s.text.trim()}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        }
      />
      {lab("chatScrub") && scroll.h > scroll.view * 1.5 ? (
        <View style={styles.scrollTrack} {...pan.panHandlers} testID="ai-scrollbar">
          <View style={[styles.scrollThumb, { backgroundColor: colors.brandPrimary, height: Math.max(40, (scroll.view * scroll.view) / scroll.h), top: (scroll.y / Math.max(1, scroll.h - scroll.view)) * (scroll.view - Math.max(40, (scroll.view * scroll.view) / scroll.h)) }]} />
        </View>
      ) : null}
      {lab("chatJump") && !atBottom && msgs.length ? (
        <Pressable onPress={() => { listRef.current?.scrollToEnd({ animated: true }); setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 350); }} style={[styles.toBottom, { backgroundColor: colors.brandPrimary }]} accessibilityLabel="Torna all'ultimo messaggio" testID="ai-scroll-bottom">
          <MaterialCommunityIcons name="arrow-down" size={24} color={colors.onBrandPrimary} />
        </Pressable>
      ) : null}
      </View>
      <KeyboardStickyView offset={{ closed: 0, opened: tabBar }}>
        <View style={[styles.composer, { borderTopColor: colors.border, backgroundColor: colors.surfaceSecondary }]}>
          {listening || dict.phase === "transcribing" || speaking || dict.error || dict.explain ? (
            <View style={styles.voiceBar} testID="ai-voice-bar">
              {dict.explain ? (
                <>
                  <MaterialCommunityIcons name="microphone" size={20} color={colors.brandPrimary} />
                  <Text style={[styles.statusText, { flex: 1 }]} testID="ai-mic-explain">
                    Per parlare con Diesel AI mentre lavori serve il microfono.
                  </Text>
                  <Button label="Consenti" size="sm" onPress={dict.askPermission} testID="ai-mic-allow" />
                  <IconButton icon="close" onPress={dict.cancelExplain} testID="ai-mic-explain-close" />
                </>
              ) : listening ? (
                <>
                  <View style={[styles.recDot, { backgroundColor: dict.heard ? colors.success : colors.error }]} />
                  <Text style={[styles.statusText, { flex: 1 }]} testID="ai-voice-status">
                    {dict.heard ? "Ti sento… fai una pausa quando hai finito" : "Ti ascolto, parla pure"}
                  </Text>
                  <Button label="Fatto" size="sm" onPress={dict.stop} testID="ai-voice-stop" />
                </>
              ) : dict.phase === "transcribing" ? (
                <>
                  <ActivityIndicator size="small" color={colors.brandPrimary} />
                  <Text style={styles.statusText}>Trascrivo…</Text>
                </>
              ) : speaking ? (
                <>
                  <MaterialCommunityIcons name="volume-high" size={18} color={colors.brandPrimary} />
                  <Text style={[styles.statusText, { flex: 1 }]}>Sto leggendo la risposta</Text>
                  <Button
                    label="Zitta"
                    size="sm"
                    variant="secondary"
                    onPress={() => {
                      Speech.stop();
                      setSpeaking(false);
                    }}
                    testID="ai-voice-mute"
                  />
                </>
              ) : (
                <>
                  <Text style={[styles.statusText, { flex: 1, color: colors.error }]} testID="ai-voice-error">
                    {dict.error}
                  </Text>
                  {dict.blocked && Platform.OS !== "web" ? <Button label="Impostazioni" size="sm" variant="secondary" onPress={() => Linking.openSettings()} testID="ai-voice-settings" /> : null}
                  <IconButton icon="close" onPress={dict.clearError} testID="ai-voice-error-close" />
                </>
              )}
            </View>
          ) : null}
          {image && isPdf ? (
            <View style={styles.attachRow} testID="ai-attachment">
              <MaterialCommunityIcons name="file-pdf-box" size={40} color={colors.brandPrimary} />
              <Text style={[styles.statusText, { flex: 1 }]} numberOfLines={1}>{image.fileName || "Documento allegato"}</Text>
              <IconButton icon="close" onPress={() => setImage(null)} testID="ai-attachment-remove" />
            </View>
          ) : atts.length ? (
            <View style={styles.attachRow} testID="ai-attachment">
              <Text style={[styles.statusText, { fontWeight: "700" }]} testID="ai-photo-count">{atts.length}/{maxPhotos()}</Text>
              {atts.map((a, i) => (
                <Pressable key={a.uri} onPress={() => setAtts((v) => v.filter((_, j) => j !== i))} testID={`ai-attachment-${i}`} accessibilityLabel={`Rimuovi foto ${i + 1}`}>
                  <Image source={{ uri: a.uri }} style={styles.thumb} contentFit="cover" />
                  <View style={[styles.thumbX, { backgroundColor: colors.surface }]}><MaterialCommunityIcons name="close" size={12} color={colors.onSurface} /></View>
                </Pressable>
              ))}
              <View style={{ flex: 1 }} />
              <IconButton icon="close" onPress={() => setAtts([])} testID="ai-attachment-remove" />
            </View>
          ) : null}
          <View style={styles.inputRow}>
            <IconButton icon="camera-outline" onPress={() => !busy && pickImage(true)} testID="ai-camera-button" />
            <IconButton icon="image-outline" onPress={() => !busy && pickImage(false)} testID="ai-gallery-button" />
            <IconButton icon="file-document-outline" onPress={() => !busy && pickDoc()} testID="ai-doc-button" />
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Scrivi a Diesel AI…"
              placeholderTextColor={colors.muted}
              style={[styles.input, { color: colors.onSurface, backgroundColor: colors.surface, borderColor: colors.border }]}
              multiline
              maxLength={4000}
              testID="ai-input"
            />
            {!text.trim() && !image ? (
              <Pressable
                onPress={() => (listening ? dict.stop() : dict.start())}
                disabled={busy || dict.phase === "transcribing"}
                style={[styles.send, { backgroundColor: listening ? colors.error : busy ? colors.surfaceTertiary : colors.brandPrimary }]}
                accessibilityLabel={listening ? "Ferma" : "Parla"}
                testID="ai-mic-button"
              >
                {busy || dict.phase === "transcribing" ? (
                  <ActivityIndicator color={colors.onBrandPrimary} />
                ) : (
                  <MaterialCommunityIcons name={listening ? "stop" : "microphone"} size={22} color={colors.onBrandPrimary} />
                )}
              </Pressable>
            ) : (
            <Pressable
              onPress={() => {
                if (image) return void send();
                const t = text;
                setText("");
                sendRef.current(t);
              }}
              disabled={busy || (!text.trim() && !image)}
              style={[styles.send, { backgroundColor: busy || (!text.trim() && !image) ? colors.surfaceTertiary : colors.brandPrimary }]}
              accessibilityLabel="Invia"
              testID="ai-send-button"
            >
              {busy ? <ActivityIndicator color={colors.onBrandPrimary} /> : <MaterialCommunityIcons name="send" size={20} color={colors.onBrandPrimary} />}
            </Pressable>
            )}
          </View>
        </View>
      </KeyboardStickyView>

      <Modal visible={modelOpen} transparent animationType="slide" onRequestClose={() => setModelOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setModelOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, paddingBottom: insets.bottom + spacing.lg }]} testID="ai-model-sheet">
            <Text style={styles.sheetTitle}>Modello di Diesel AI</Text>
            <GeminiModelPicker onPicked={() => setModelOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={historyOpen} transparent animationType="slide" onRequestClose={() => setHistoryOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setHistoryOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, paddingBottom: insets.bottom + spacing.lg }]} testID="ai-history-sheet">
            <Text style={styles.sheetTitle}>Cronologia conversazioni</Text>
            <Button label="Nuova conversazione" icon="plus" variant="secondary" size="sm" onPress={newThread} testID="ai-history-new" />
            <FlatList
              data={threadsQ.data ?? []}
              keyExtractor={(t) => t.id}
              style={{ maxHeight: 420 }}
              ListEmptyComponent={<Text style={styles.statusText}>Nessuna conversazione salvata.</Text>}
              renderItem={({ item }) => (
                <View style={[styles.threadRow, { borderBottomColor: colors.divider }]}>
                  <Pressable style={{ flex: 1, gap: 2, paddingVertical: spacing.sm }} onPress={() => openThread(item.id)} testID={`ai-thread-${item.id}`}>
                    <Text style={[styles.threadTitle, item.id === threadId ? { color: colors.brandPrimary } : null]} numberOfLines={1}>
                      {item.title}
                    </Text>
                    {item.last ? (
                      <Text style={styles.statusText} numberOfLines={1}>
                        {item.last}
                      </Text>
                    ) : null}
                  </Pressable>
                  <IconButton icon="delete-outline" tone="danger" onPress={() => setToDelete(item)} testID={`ai-thread-delete-${item.id}`} />
                </View>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <Modal visible={memoryOpen} transparent animationType="slide" onRequestClose={() => setMemoryOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setMemoryOpen(false)}>
          <Pressable style={[styles.sheet, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border, paddingBottom: insets.bottom + spacing.lg }]} testID="ai-memory-sheet">
            <Text style={styles.sheetTitle}>Cosa ho imparato</Text>
            <Text style={styles.statusText}>Fatti che Diesel AI ricorda in ogni conversazione. Dille «ricorda che…» per insegnarle qualcosa.</Text>
            {memoryQ.isLoading ? <ActivityIndicator color={colors.brandPrimary} /> : null}
            <FlatList
              data={memoryQ.data ?? []}
              keyExtractor={(m) => m.id}
              style={{ maxHeight: 420 }}
              ListEmptyComponent={memoryQ.isLoading ? undefined : <Text style={styles.statusText}>Ancora niente in memoria.</Text>}
              renderItem={({ item }) => (
                <View style={[styles.threadRow, { borderBottomColor: colors.divider }]} testID={`ai-memory-${item.id}`}>
                  <MaterialCommunityIcons name="brain" size={18} color={colors.brandPrimary} />
                  <Text style={[styles.suggText, { paddingVertical: spacing.sm }]}>{item.text}</Text>
                  <IconButton icon="close" onPress={() => delMemory.mutate(item.id)} testID={`ai-memory-delete-${item.id}`} />
                </View>
              )}
            />
          </Pressable>
        </Pressable>
      </Modal>

      <ConfirmDialog
        visible={!!toDelete}
        title="Eliminare la conversazione?"
        message={`"${toDelete?.title ?? ""}" verrà cancellata. Quello che Diesel AI ha imparato resta in memoria.`}
        confirmLabel="Elimina"
        onConfirm={() => {
          if (toDelete) delThread.mutate(toDelete.id);
          setToDelete(null);
        }}
        onCancel={() => setToDelete(null)}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  screen: { flex: 1 },
  bubbleRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm },
  avatar: { width: 30, height: 30, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  bubble: { maxWidth: "86%", borderRadius: radius.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm + 2, gap: spacing.sm, flexShrink: 1 },
  mineText: { fontSize: fontSizes.base, lineHeight: 22 },
  photo: { width: 220, height: 160, borderRadius: radius.md },
  photoGrid: { flexDirection: "row", flexWrap: "wrap", gap: 4, maxWidth: 232 },
  photoSmall: { width: 72, height: 72, borderRadius: radius.sm },
  thumbX: { position: "absolute", top: -4, right: -4, width: 18, height: 18, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  scrollTrack: { position: "absolute", right: 0, top: 0, bottom: 0, width: 24, alignItems: "center" },
  scrollThumb: { position: "absolute", width: 6, borderRadius: 3, opacity: 0.6 },
  toBottom: { position: "absolute", right: 28, bottom: 16, width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", elevation: 4 },
  thinking: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: 2 },
  statusText: { color: colors.muted, fontSize: fontSizes.sm },
  toolRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  toolChip: { flexDirection: "row", alignItems: "center", gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  toolText: { color: colors.muted, fontSize: 11 },
  empty: { flex: 1, alignItems: "center", justifyContent: "center", gap: spacing.md, paddingVertical: spacing.xl },
  hero: { width: 72, height: 72, borderRadius: 36, alignItems: "center", justifyContent: "center" },
  heroTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl },
  heroSub: { color: colors.muted, fontSize: fontSizes.sm, textAlign: "center", lineHeight: 20, paddingHorizontal: spacing.sm },
  sugg: { flexDirection: "row", alignItems: "center", gap: spacing.md, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, minHeight: 48 },
  suggText: { color: colors.onSurface, fontSize: fontSizes.base, flex: 1 },
  composer: { borderTopWidth: 1, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, gap: spacing.xs },
  actionsCard: { borderWidth: 1.5, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xs },
  actionsTitle: { color: colors.brandPrimary, fontSize: fontSizes.sm, fontWeight: "700", textTransform: "uppercase" },
  actionRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.xs },
  voiceBar: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm, minHeight: 44 },
  recDot: { width: 12, height: 12, borderRadius: 6 },
  attachRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.sm },
  thumb: { width: 44, height: 44, borderRadius: radius.sm },
  inputRow: { flexDirection: "row", alignItems: "flex-end", gap: 2 },
  input: { flex: 1, minHeight: 44, maxHeight: 130, borderWidth: 1, borderRadius: 22, paddingHorizontal: spacing.md, paddingTop: 11, paddingBottom: 11, fontSize: fontSizes.base },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", marginLeft: spacing.xs },
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" },
  sheet: { borderTopLeftRadius: radius.lg, borderTopRightRadius: radius.lg, borderWidth: 1, padding: spacing.lg, gap: spacing.md },
  sheetTitle: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.lg },
  threadRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderBottomWidth: 1 },
  threadTitle: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 },
}));
