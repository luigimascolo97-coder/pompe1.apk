// Assistente vocale: registra (stop automatico sul silenzio) → trascrive → Gemini propone azioni → l'utente conferma.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import * as Speech from "expo-speech";
import { useFocusEffect, useRouter } from "expo-router";
import {
  AudioModule,
  RecordingPresets,
  getRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from "react-native";
import { KeyboardAwareScrollView } from "react-native-keyboard-controller";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Protected, useAuth } from "@/src/lib/auth";
import { api, getToken } from "@/src/lib/api";
import type { VoiceAction, VoiceInterpretation } from "@/src/lib/types";
import { safeBack } from "@/src/navigation";
import { uploadForm } from "@/src/utils/upload";
import { micErrorMessage, webMicPermission, WebRecorder, type WebRecording } from "@/src/lib/web-recorder";
import { Badge, Button, Card, Header, Input, MaterialCommunityIcons, Screen } from "@/src/components/ui";
import { useToast } from "@/src/components/toast";
import { QuickCommands } from "@/src/components/quick-commands";
import { Briefing, ChatHistory, VoiceToggles, type ChatTurn } from "@/src/components/assistant-chat";
import { storage } from "@/src/utils/storage";
import { makeStyles, spacing, fonts, fontSizes, radius, useTheme } from "@/src/theme";

type Phase = "idle" | "listening" | "thinking" | "review" | "done";

const ACTION_ICONS: Record<string, string> = {
  create_customer: "account-plus",
  create_job: "wrench-outline",
  update_job_status: "progress-check",
  adjust_stock: "package-variant",
  create_part: "package-variant-closed",
  add_payment: "cash-check",
  create_expense: "cash-clock",
};

const EXAMPLES = [
  "Nuovo lavoro per Mario Rossi, iniettori Ducato targa AB123CD, domani",
  "Il lavoro di Rossi è completato",
  "Carica 5 filtri gasolio",
  "Rossi ha pagato 200 euro in contanti",
  "Quanto devo ancora incassare?",
];

const SILENCE_MS = 1800;
const IS_WEB = Platform.OS === "web";
const SILENT_DB = -60; // sotto questo livello il microfono non ha catturato voce
const MUTED_MSG =
  "Il microfono non riceve la tua voce (livello quasi zero). Controlla che il microfono non sia disattivato dalle impostazioni privacy del telefono, coperto o usato da un'altra app, e che il browser abbia il permesso Microfono.";
const MAX_MS = 60000;
const CHAT_KEY = "assistant_chat";
const YES = /^(s[iì]+|certo|conferma(to)?|confermo|ok(ay)?|va bene|procedi|fallo|vai|esatto|perfetto|d'accordo)(?=$|[^a-z0-9à-ÿ])/i;
const NO = /^(no+|annulla|lascia (stare|perdere)|non (farlo|ora)|stop|aspetta|niente)(?=$|[^a-z0-9à-ÿ])/i;
const STOP_WORDS = /^(basta|fine|chiudi|ho finito)(?=$|[^a-z0-9à-ÿ])/i;
const clean = (t: string) => t.trim().toLowerCase().replace(/[.,!?]+$/g, "");

export default function AssistenteRoute() {
  return (
    <Protected>
      <Assistente />
    </Protected>
  );
}

function Assistente() {
  const styles = useStyles();
  const { colors } = useTheme();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const queryClient = useQueryClient();
  useAuth();

  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const recState = useAudioRecorderState(recorder, 100);

  const [phase, setPhase] = useState<Phase>("idle");
  const [text, setText] = useState("");
  const [result, setResult] = useState<VoiceInterpretation | null>(null);
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [outcomes, setOutcomes] = useState<Record<string, { ok: boolean; message: string }>>({});
  const [error, setError] = useState<string | null>(null);
  const [permBlocked, setPermBlocked] = useState(false);

  const turn = useRef(0);
  const startedAt = useRef(0);
  const floor = useRef<number | null>(null);
  const samples = useRef<number[]>([]);
  const spoke = useRef(false);
  const lastLoud = useRef(0);
  const stopping = useRef(false);
  const preparing = useRef(false);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const web = useRef<WebRecorder | null>(null);
  const [webLevel, setWebLevel] = useState<number | null>(null);
  const [levelThreshold, setLevelThreshold] = useState<number | null>(null);
  const metering = IS_WEB ? webLevel : recState.metering;

  // conversazione che ricorda, risposta a voce, mani libere, conferma a voce
  const [chat, setChat] = useState<ChatTurn[]>([]);
  const chatRef = useRef<ChatTurn[]>([]);
  const [voiceOn, setVoiceOn] = useState(true);
  const [handsFree, setHandsFree] = useState(false);
  const voiceRef = useRef(true);
  const handsRef = useRef(false);
  const confirming = useRef(false);
  const [resultFrom, setResultFrom] = useState<number | null>(null); // turni della risposta attuale, già mostrata nella scheda
  const startRef = useRef<(() => void) | null>(null);
  const confirmRef = useRef<(() => void) | null>(null);
  const cancelRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    storage.getItem(CHAT_KEY, "").then((v) => {
      try {
        const arr = v ? (JSON.parse(String(v)) as ChatTurn[]) : [];
        chatRef.current = arr;
        setChat(arr);
      } catch {
        chatRef.current = [];
      }
    });
    storage.getItem<string>("assistant_voice", "on").then((v) => {
      voiceRef.current = v !== "off";
      setVoiceOn(v !== "off");
    });
    storage.getItem("assistant_handsfree", false).then((v) => {
      handsRef.current = !!v;
      setHandsFree(!!v);
    });
  }, []);
  const pushChat = useCallback((turns: ChatTurn[]) => {
    const next = [...chatRef.current, ...turns].slice(-30);
    chatRef.current = next;
    setChat(next);
    storage.setItem(CHAT_KEY, JSON.stringify(next));
  }, []);
  const clearChat = () => {
    chatRef.current = [];
    setChat([]);
    storage.removeItem(CHAT_KEY);
  };
  const say = useCallback((msg: string, then?: () => void) => {
    if (!voiceRef.current || !msg) {
      then?.();
      return;
    }
    Speech.stop();
    Speech.speak(msg, { language: "it-IT", rate: 1.02, onDone: () => then?.(), onError: () => then?.() });
  }, []);
  // dopo la risposta: in mani libere riascolta da solo
  const afterReply = useCallback(() => {
    if (handsRef.current) setTimeout(() => startRef.current?.(), 350);
  }, []);
  const setVoice = (v: boolean) => {
    voiceRef.current = v;
    setVoiceOn(v);
    storage.setItem("assistant_voice", v ? "on" : "off");
    if (!v) Speech.stop();
  };
  const setHands = (v: boolean) => {
    handsRef.current = v;
    setHandsFree(v);
    storage.setItem("assistant_handsfree", v);
    if (v) toast.show("Mani libere: dopo ogni risposta ti riascolto. Di' «basta» per fermarmi");
  };
  const briefing = useQuery({ queryKey: ["voice-briefing"], queryFn: () => api.get<{ text: string; suggestions: string[] }>("/api/voice/briefing"), staleTime: 5 * 60000 });

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true }).catch(() => {});
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (IS_WEB) {
        // sul browser controllo il permesso senza aprire il microfono
        const deniedMsg = micErrorMessage({ name: "NotAllowedError" }).message;
        webMicPermission().then((p) => {
          setPermBlocked(p === "denied");
          if (p === "denied") setError(deniedMsg);
          else setError((e) => (e === deniedMsg ? null : e));
        });
      } else {
        getRecordingPermissionsAsync()
          .then((p) => setPermBlocked(!p.granted && !p.canAskAgain))
          .catch(() => {});
      }
      return () => {
        Speech.stop();
        if (watchdog.current) clearTimeout(watchdog.current);
        web.current?.release();
        try {
          if (recorder.isRecording) recorder.stop().catch(() => {});
        } catch {
          // recorder già rilasciato all'unmount
        }
      };
    }, [recorder]),
  );

  const interpret = useCallback(
    async (command: string, myTurn: number) => {
      setPhase("thinking");
      setError(null);
      try {
        const res = await api.post<VoiceInterpretation>("/api/voice/interpret", { text: command, history: chatRef.current.slice(-12) });
        if (myTurn !== turn.current) return;
        setResult(res);
        setSelected(Object.fromEntries(res.actions.map((a) => [a.id, true])));
        setOutcomes({});
        setPhase("review");
        setText("");
        setResultFrom(chatRef.current.length);
        pushChat([
          { role: "user", text: command },
          { role: "assistant", text: res.reply + (res.actions.length ? ` (${res.actions.map((a) => a.summary).join("; ")})` : "") },
        ]);
        confirming.current = res.actions.length > 0;
        say(res.actions.length ? `${res.reply} Confermi? Rispondi sì o no.` : res.reply, afterReply);
      } catch (e) {
        if (myTurn !== turn.current) return;
        setError(e instanceof Error ? e.message : "Non ho capito, riprova");
        setPhase("idle");
      }
    },
    [pushChat, say, afterReply],
  );

  const stopAndSend = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    if (watchdog.current) clearTimeout(watchdog.current);
    const myTurn = turn.current;
    let objectUrl: string | null = null;
    try {
      let uri: string | null;
      let name = "comando.m4a";
      let mimeType = "audio/m4a";
      let webRec: WebRecording | null = null;
      if (IS_WEB) {
        setWebLevel(null);
        webRec = (await web.current?.stop()) ?? null;
        if (!webRec || webRec.durationMs < 500) {
          setPhase("idle");
          return;
        }
        const muted = webRec.metered && webRec.peakDb < SILENT_DB;
        if (muted && webRec.durationMs >= 1500) {
          setError(MUTED_MSG);
          setPhase("idle");
          return;
        }
        if (webRec.blob.size < 1000) {
          setError("Il browser non ha registrato audio. Controlla che il sito abbia il permesso del microfono (lucchetto accanto all'indirizzo → Impostazioni sito → Microfono) e che nessun'altra app stia usando il microfono.");
          setPhase("idle");
          return;
        }
        objectUrl = URL.createObjectURL(webRec.blob);
        uri = objectUrl;
        name = `comando.${webRec.ext}`;
        mimeType = webRec.mimeType;
      } else {
        await recorder.stop();
        uri = recorder.uri;
        if (!uri || Date.now() - startedAt.current < 500) {
          setPhase("idle");
          return;
        }
      }
      setPhase("thinking");
      const token = await getToken();
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/voice/transcribe`, {
        files: { audio: { uri, name, mimeType } },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Trascrizione non riuscita, riprova");
      const body = (await res.json()) as { text: string; reason?: string };
      if (myTurn !== turn.current) return;
      if (!body.text) {
        const quiet = webRec && ((webRec.metered && webRec.peakDb < SILENT_DB) || (body.reason === "too_short" && webRec.durationMs >= 1500));
        setError(
          quiet
            ? MUTED_MSG
            : body.reason === "too_short"
              ? "Registrazione troppo breve: parla subito dopo il tocco e tocca di nuovo quando hai finito."
              : "Non ho capito le parole: riprova parlando vicino al telefono, oppure scrivi il comando qui sotto.",
        );
        setPhase("idle");
        return;
      }
      setText(body.text);
      const said = clean(body.text);
      if (STOP_WORDS.test(said)) {
        handsRef.current = false;
        setHandsFree(false);
        storage.setItem("assistant_handsfree", false);
        setText("");
        setPhase(confirming.current ? "review" : "idle");
        say("Va bene, mi fermo.");
        return;
      }
      if (confirming.current && YES.test(said)) {
        setText("");
        setPhase("review");
        confirmRef.current?.();
        return;
      }
      if (confirming.current && NO.test(said)) {
        setText("");
        cancelRef.current?.();
        return;
      }
      confirming.current = false;
      await interpret(body.text, myTurn);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore registrazione");
      setPhase("idle");
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      stopping.current = false;
    }
  }, [recorder, interpret, say]);

  // livello del microfono sul browser per lo stop automatico
  useEffect(() => {
    if (!IS_WEB || phase !== "listening") return;
    const id = setInterval(() => setWebLevel(web.current?.level() ?? null), 100);
    return () => clearInterval(id);
  }, [phase]);

  // Stop automatico sul silenzio: soglia = rumore di fondo + 12 dB, misurato all'avvio.
  useEffect(() => {
    if (phase !== "listening") return;
    const m = metering;
    if (typeof m !== "number") return; // metering non disponibile: resta lo stop manuale
    const elapsed = Date.now() - startedAt.current;
    if (elapsed < 400) return;
    if (floor.current === null) {
      samples.current.push(m);
      if (elapsed > 900) {
        // tetto a -45 dB: se si parla subito dopo il tocco il "rumore di fondo" non è la voce
        floor.current = Math.min(...samples.current, -45);
        setLevelThreshold(floor.current + 12);
      }
      return;
    }
    const threshold = floor.current + 12;
    if (m > threshold) {
      spoke.current = true;
      lastLoud.current = Date.now();
    } else if (spoke.current && Date.now() - lastLoud.current > SILENCE_MS) {
      stopAndSend();
    }
  }, [metering, phase, stopAndSend]);

  const startListening = async () => {
    if (preparing.current || phase === "listening" || phase === "thinking") return;
    Speech.stop();
    if (phase !== "review") confirming.current = false;
    preparing.current = true;
    setError(null);
    if (IS_WEB) {
      const r = new WebRecorder();
      r.primeAudio(); // nel gesto del tocco, prima di qualsiasi await
      try {
        await r.start();
      } catch (e) {
        const { message, denied } = micErrorMessage(e);
        r.release();
        setPermBlocked(denied);
        setError(message);
        setPhase("idle");
        preparing.current = false;
        return;
      }
      web.current = r;
      r.onEnded = () => stopAndSend();
      setPermBlocked(false);
      turn.current += 1;
      floor.current = null;
      setLevelThreshold(null);
      samples.current = [];
      spoke.current = false;
      startedAt.current = Date.now();
      lastLoud.current = Date.now();
      if (!confirming.current && !handsRef.current) setResult(null);
      setPhase("listening");
      watchdog.current = setTimeout(() => stopAndSend(), MAX_MS);
      preparing.current = false;
      return;
    }
    try {
      let perm = await getRecordingPermissionsAsync();
      if (!perm.granted && perm.canAskAgain) perm = await AudioModule.requestRecordingPermissionsAsync();
      if (!perm.granted) {
        setPermBlocked(!perm.canAskAgain);
        setError("Serve il microfono per dettare i comandi. Puoi anche scriverli qui sotto.");
        return;
      }
      setPermBlocked(false);
      await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
      await recorder.prepareToRecordAsync();
      turn.current += 1;
      floor.current = null;
      setLevelThreshold(null);
      samples.current = [];
      spoke.current = false;
      startedAt.current = Date.now();
      lastLoud.current = Date.now();
      recorder.record();
      if (!confirming.current && !handsRef.current) setResult(null);
      setPhase("listening");
      watchdog.current = setTimeout(() => stopAndSend(), MAX_MS);
    } catch {
      setError("Impossibile avviare la registrazione, riprova");
      setPhase("idle");
    } finally {
      preparing.current = false;
    }
  };

  const [docName, setDocName] = useState<string | null>(null);
  const attach = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ["application/pdf", "image/*"], copyToCacheDirectory: true, multiple: false });
    if (r.canceled || !r.assets[0]) return;
    const a = r.assets[0];
    const myTurn = ++turn.current;
    setDocName(a.name || "documento");
    setResult(null);
    setError(null);
    setPhase("thinking");
    try {
      const token = await getToken();
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/voice/document`, {
        fields: { text: text.trim() },
        files: { file: { uri: a.uri, name: a.name || "documento.pdf", mimeType: a.mimeType || "application/pdf" } },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) {
        const b = await res.json().catch(() => null);
        throw new Error(typeof b?.detail === "string" ? b.detail : "Documento non letto, riprova");
      }
      const body = (await res.json()) as VoiceInterpretation;
      if (myTurn !== turn.current) return;
      setResult(body);
      setText(""); // l'istruzione vale solo per questo documento
      setResultFrom(chatRef.current.length);
      pushChat([
        { role: "user", text: body.text },
        { role: "assistant", text: body.reply + (body.actions.length ? ` (${body.actions.map((x) => x.summary).join("; ")})` : "") },
      ]);
      confirming.current = body.actions.length > 0;
      say(body.actions.length ? `${body.reply} Confermi? Rispondi sì o no.` : body.reply, afterReply);
      setSelected(Object.fromEntries(body.actions.map((x) => [x.id, true])));
      setOutcomes({});
      setPhase("review");
    } catch (e) {
      if (myTurn !== turn.current) return;
      setError(e instanceof Error ? e.message : "Documento non letto, riprova");
      setPhase("idle");
    } finally {
      setDocName(null);
    }
  };

  const sendText = () => {
    const t = text.trim();
    if (!t) return;
    if (confirming.current && phase === "review" && YES.test(clean(t))) {
      setText("");
      confirmRef.current?.();
      return;
    }
    if (confirming.current && phase === "review" && NO.test(clean(t))) {
      setText("");
      cancelRef.current?.();
      return;
    }
    turn.current += 1;
    interpret(t, turn.current);
  };

  const execute = useMutation({
    mutationFn: (actions: VoiceAction[]) => api.post<{ results: { id: string; ok: boolean; message: string }[] }>("/api/voice/execute", { actions }),
    onSuccess: (res) => {
      queryClient.invalidateQueries();
      setOutcomes(Object.fromEntries(res.results.map((r) => [r.id, { ok: r.ok, message: r.message }])));
      const ok = res.results.filter((r) => r.ok).length;
      toast.show(ok === res.results.length ? "Fatto! Dati aggiornati" : `${ok} su ${res.results.length} azioni completate`, ok ? "success" : "error");
      setPhase("done");
      confirming.current = false;
      const msg = `${ok === res.results.length ? "Fatto." : `Ho completato ${ok} operazioni su ${res.results.length}.`} ${res.results.map((r) => r.message).join(". ")}`;
      pushChat([{ role: "assistant", text: msg }]);
      say(msg, afterReply);
    },
    onError: (e) => {
      // stato incerto: torna a "done" per evitare di ripetere azioni già eseguite
      queryClient.invalidateQueries();
      setError(`${e instanceof Error ? e.message : "Errore"} — controlla i dati prima di riprovare`);
      setPhase("done");
    },
  });

  const chosen = (result?.actions ?? []).filter((a) => selected[a.id]);
  // ferma subito il microfono e il timer (annulla / nuovo comando durante l'ascolto)
  const stopRecording = () => {
    if (watchdog.current) clearTimeout(watchdog.current);
    web.current?.release();
    web.current = null;
    try {
      if (recorder.isRecording) recorder.stop().catch(() => {});
    } catch {
      // registratore già fermo
    }
    stopping.current = false;
  };
  const reset = () => {
    turn.current += 1;
    stopRecording();
    setResultFrom(null);
    confirming.current = false;
    Speech.stop();
    setResult(null);
    setText("");
    setOutcomes({});
    setError(null);
    setPhase("idle");
  };

  const listening = phase === "listening";
  const pendingProposal = !!result && result.actions.length > 0 && Object.keys(outcomes).length === 0;
  // i callback vocali leggono sempre la versione aggiornata di queste funzioni
  useEffect(() => {
    startRef.current = () => {
      startListening();
    };
    confirmRef.current = () => {
      if (chosen.length) execute.mutate(chosen);
      else {
        toast.show("Nessuna modifica selezionata: spunta quelle da fare", "error");
        say("Non hai selezionato nessuna modifica.", afterReply);
      }
    };
    cancelRef.current = () => {
      pushChat([{ role: "assistant", text: "Va bene, non faccio niente." }]);
      reset();
      say("Va bene, non faccio niente.", afterReply);
    };
  });
  const ask = (q: string) => {
    setText(q);
    turn.current += 1;
    interpret(q, turn.current);
  };

  return (
    <Screen testID="assistente-screen">
      <Header title="Assistente" subtitle="Parla come con una persona: confermi tu, anche a voce" onBack={() => safeBack(router)} />
      <KeyboardAwareScrollView contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]} bottomOffset={24} keyboardShouldPersistTaps="handled">
        <View style={styles.micWrap}>
          <Pressable
            testID="assistente-mic-button"
            accessibilityRole="button"
            accessibilityLabel={listening ? "Ferma registrazione" : "Inizia a parlare"}
            onPress={listening ? stopAndSend : startListening}
            disabled={phase === "thinking"}
            style={({ pressed }) => [
              styles.mic,
              { backgroundColor: listening ? colors.error : colors.brandPrimary },
              pressed && { transform: [{ scale: 0.96 }] },
              phase === "thinking" && { opacity: 0.6 },
            ]}
          >
            {phase === "thinking" ? (
              <ActivityIndicator color={colors.onBrandPrimary} size="large" />
            ) : (
              <MaterialCommunityIcons name={listening ? "stop" : "microphone"} size={48} color={listening ? colors.onError : colors.onBrandPrimary} />
            )}
          </Pressable>
          <Text style={styles.micLabel} testID="assistente-status">
            {listening ? "Ti ascolto… tocca per inviare" : phase === "thinking" ? "Sto elaborando…" : "Tocca e parla"}
          </Text>
          {listening ? <VoiceLevel db={typeof metering === "number" ? metering : null} threshold={levelThreshold} /> : null}
          {permBlocked ? (
            <Button
              label={IS_WEB ? "Ho dato il permesso: ricarica" : "Apri impostazioni microfono"}
              icon={IS_WEB ? "refresh" : "cog"}
              variant="secondary"
              size="sm"
              onPress={() => (IS_WEB ? window.location.reload() : Linking.openSettings())}
              testID="assistente-open-settings-button"
            />
          ) : null}
        </View>

        <VoiceToggles voice={voiceOn} handsFree={handsFree} onVoice={setVoice} onHandsFree={setHands} />
        {!result && phase !== "thinking" && !listening && briefing.data ? (
          <Briefing text={briefing.data.text} suggestions={briefing.data.suggestions} onAsk={ask} onSpeak={() => say(briefing.data.text)} />
        ) : null}

        <QuickCommands
          draft={text}
          disabled={phase === "thinking" || listening || execute.isPending}
          onRun={(t) => {
            setText(t);
            turn.current += 1;
            interpret(t, turn.current);
          }}
          onPrefill={(t) => {
            setResult(null);
            setError(null);
            setText(t);
            toast.show("Completa il comando e premi Invia");
          }}
        />

        <View style={styles.inputRow}>
          <Input
            testID="assistente-text-input"
            value={text}
            onChangeText={setText}
            placeholder="Oppure scrivi il comando…"
            returnKeyType="send"
            onSubmitEditing={sendText}
            style={{ flex: 1 }}
          />
          <Button label="Invia" icon="send" size="sm" onPress={sendText} disabled={!text.trim() || phase === "thinking" || listening} testID="assistente-send-button" />
        </View>
        <Button
          label={docName ? `Leggo ${docName}…` : "Allega documento (fattura, bolletta, F24)"}
          icon="paperclip"
          variant="secondary"
          size="sm"
          onPress={attach}
          loading={!!docName}
          disabled={phase === "thinking" || listening || execute.isPending}
          testID="assistente-attach-button"
        />
        <Text style={styles.attachHint}>{"L'assistente legge importo, numero e scadenze e ti propone le operazioni: confermi tu. Puoi scrivere sopra un'istruzione (es. «registra solo la prima rata»)."}</Text>

        {error ? (
          <Text style={styles.error} testID="assistente-error">
            {error}
          </Text>
        ) : null}

        {result ? (
          <View style={{ gap: spacing.md }}>
            <Card testID="assistente-reply-card">
              <View style={styles.replyRow}>
                <MaterialCommunityIcons name="robot-outline" size={22} color={colors.brandPrimary} />
                <Text style={styles.reply} testID="assistente-reply">
                  {result.reply || "Ecco cosa ho capito."}
                </Text>
              </View>
            </Card>

            {result.actions.length > 0 ? (
              <>
                <Text style={styles.sectionLabel}>Modifiche proposte — tocca per escludere</Text>
                {result.actions.map((a) => {
                  const out = outcomes[a.id];
                  const on = !!selected[a.id];
                  return (
                    <Pressable
                      key={a.id}
                      testID={`assistente-action-${a.type}-${result.actions.indexOf(a)}`}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      aria-checked={on}
                      disabled={phase === "done" || execute.isPending}
                      onPress={() => setSelected((s) => ({ ...s, [a.id]: !s[a.id] }))}
                      style={[styles.action, { borderColor: on ? colors.brandPrimary : colors.border, opacity: on || out ? 1 : 0.55 }]}
                    >
                      <MaterialCommunityIcons name={(ACTION_ICONS[a.type] ?? "check") as any} size={22} color={colors.brandPrimary} />
                      <View style={{ flex: 1, gap: 4 }}>
                        <Text style={styles.actionText}>{a.summary}</Text>
                        {out ? <Badge label={out.message} tone={out.ok ? "success" : "error"} testID={`assistente-outcome-${a.type}`} /> : null}
                      </View>
                      {!out ? <MaterialCommunityIcons name={on ? "checkbox-marked" : "checkbox-blank-outline"} size={24} color={on ? colors.brandPrimary : colors.muted} /> : null}
                    </Pressable>
                  );
                })}
                {pendingProposal && phase !== "done" ? (
                  <View style={styles.confirmRow}>
                    <Button label="Annulla" variant="secondary" onPress={reset} disabled={execute.isPending} testID="assistente-cancel-button" style={{ flex: 1 }} />
                    <Button
                      label={`Conferma (${chosen.length})`}
                      icon="check"
                      onPress={() => {
                        if (listening) {
                          turn.current += 1; // ignora la registrazione in corso
                          stopRecording();
                          setPhase("review");
                        }
                        execute.mutate(chosen);
                      }}
                      loading={execute.isPending}
                      disabled={chosen.length === 0}
                      testID="assistente-confirm-button"
                      style={{ flex: 2 }}
                    />
                  </View>
                ) : (
                  <Button label="Nuovo comando" icon="microphone" variant="secondary" onPress={reset} testID="assistente-new-button" />
                )}
              </>
            ) : (
              <Button label="Nuovo comando" icon="microphone" variant="secondary" onPress={reset} testID="assistente-new-button" />
            )}
          </View>
        ) : phase !== "thinking" && !listening ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={styles.sectionLabel}>Prova a dire</Text>
            {EXAMPLES.map((ex, i) => (
              <Pressable key={ex} onPress={() => setText(ex)} style={styles.example} testID={`assistente-example-${i}`} accessibilityRole="button">
                <MaterialCommunityIcons name="format-quote-open" size={16} color={colors.muted} />
                <Text style={styles.exampleText}>{ex}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ChatHistory turns={(result && resultFrom !== null ? chat.slice(0, resultFrom) : chat).slice(-10)} onClear={clearChat} />
      </KeyboardAwareScrollView>
    </Screen>
  );
}

// Barra del livello voce: segmenti che si accendono con il volume (dBFS da -65 a -15)
const SEGMENTS = 14;
function VoiceLevel({ db, threshold }: { db: number | null; threshold: number | null }) {
  const styles = useStyles();
  const { colors } = useTheme();
  const level = db === null ? 0 : Math.max(0, Math.min(1, (db + 65) / 50));
  const lit = Math.round(level * SEGMENTS);
  const heard = db !== null && db > Math.min(threshold ?? -45, -35);
  const clipping = db !== null && db > -8;
  return (
    <View style={{ alignItems: "center", gap: spacing.xs }} testID="assistente-voice-level" accessibilityLabel={heard ? "Ti sento" : "In attesa della voce"}>
      <View style={styles.levelRow}>
        {Array.from({ length: SEGMENTS }, (_, i) => (
          <View
            key={i}
            testID={i < lit ? "assistente-level-on" : undefined}
            style={[
              styles.levelSeg,
              { height: 8 + i * 2, backgroundColor: i < lit ? (clipping && i === SEGMENTS - 1 ? colors.error : heard ? colors.success : colors.brandPrimary) : colors.border },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.levelText, { color: heard ? colors.success : colors.muted }]} testID="assistente-level-text">
        {db === null && !IS_WEB ? "Livello non disponibile su questo dispositivo" : heard ? "Ti sento" : "Parla pure, il microfono è acceso"}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => ({
  attachHint: { color: colors.muted, fontSize: fontSizes.sm, marginTop: -spacing.xs },
  levelRow: { flexDirection: "row", alignItems: "flex-end", gap: 4, height: 36 },
  levelSeg: { width: 8, borderRadius: 3 },
  levelText: { fontSize: fontSizes.sm, fontWeight: "600" },
  content: { paddingHorizontal: spacing.lg, gap: spacing.lg, paddingTop: spacing.md },
  micWrap: { alignItems: "center", gap: spacing.md, paddingVertical: spacing.md },
  mic: { width: 112, height: 112, borderRadius: 56, alignItems: "center", justifyContent: "center", elevation: 8 },
  micLabel: { color: colors.onSurface, fontFamily: fonts.displayBold, fontSize: fontSizes.xl, textTransform: "uppercase" },
  inputRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  error: { color: colors.error, fontSize: fontSizes.base, textAlign: "center" },
  replyRow: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  reply: { flex: 1, color: colors.onSurface, fontSize: fontSizes.lg, lineHeight: 22 },
  sectionLabel: { color: colors.muted, fontSize: fontSizes.sm, fontWeight: "600", textTransform: "uppercase", letterSpacing: 0.5 },
  action: { flexDirection: "row", alignItems: "center", gap: spacing.md, padding: spacing.md, borderRadius: radius.md, borderWidth: 2, backgroundColor: colors.surfaceSecondary, minHeight: 56 },
  actionText: { color: colors.onSurface, fontSize: fontSizes.base, fontWeight: "600" },
  confirmRow: { flexDirection: "row", gap: spacing.md },
  example: { flexDirection: "row", gap: spacing.sm, alignItems: "center", padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSecondary, borderWidth: 1, borderColor: colors.border },
  exampleText: { flex: 1, color: colors.onSurfaceSecondary, fontSize: fontSizes.base },
}));
