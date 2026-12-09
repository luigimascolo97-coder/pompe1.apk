// Dettatura per Diesel AI: registra (browser o telefono), si ferma da sola dopo una pausa e trascrive in italiano.

import {
  AudioModule,
  RecordingPresets,
  getRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";

import { getToken } from "@/src/lib/api";
import { micErrorMessage, WebRecorder } from "@/src/lib/web-recorder";
import { uploadForm } from "@/src/utils/upload";

const IS_WEB = Platform.OS === "web";
const SILENCE_MS = 1600;
const MAX_MS = 60000;

export type DictationPhase = "idle" | "listening" | "transcribing";

export function useDictation(onText: (text: string) => void) {
  const recorder = useAudioRecorder({ ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true });
  const recState = useAudioRecorderState(recorder, 120);
  const [phase, setPhase] = useState<DictationPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [blocked, setBlocked] = useState(false);
  const [explain, setExplain] = useState(false); // spiegazione prima della richiesta di sistema
  const [webLevel, setWebLevel] = useState<number | null>(null);
  const web = useRef<WebRecorder | null>(null);
  const started = useRef(0);
  const lastLoud = useRef(0);
  const spoke = useRef(false);
  const floor = useRef<number | null>(null);
  const samples = useRef<number[]>([]);
  const stopping = useRef(false);
  const watchdog = useRef<ReturnType<typeof setTimeout> | null>(null);
  const textCb = useRef(onText);
  textCb.current = onText;
  const level = IS_WEB ? webLevel : recState.metering;

  const stop = useCallback(async () => {
    if (stopping.current) return;
    stopping.current = true;
    if (watchdog.current) clearTimeout(watchdog.current);
    let objectUrl: string | null = null;
    try {
      let uri: string | null = null;
      let name = "voce.m4a";
      let mimeType = "audio/m4a";
      if (IS_WEB) {
        const r = await web.current?.stop();
        web.current = null;
        if (!r || r.blob.size < 1000) {
          setPhase("idle");
          setError("Non ho registrato audio: controlla il permesso del microfono.");
          return;
        }
        objectUrl = URL.createObjectURL(r.blob);
        uri = objectUrl;
        name = `voce.${r.ext}`;
        mimeType = r.mimeType;
      } else {
        await recorder.stop();
        uri = recorder.uri;
      }
      if (!uri || Date.now() - started.current < 500) {
        setPhase("idle");
        return;
      }
      setPhase("transcribing");
      const token = await getToken();
      const res = await uploadForm(`${process.env.EXPO_PUBLIC_BACKEND_URL}/api/voice/transcribe`, {
        files: { audio: { uri, name, mimeType } },
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) throw new Error("Trascrizione non riuscita, riprova");
      const body = (await res.json()) as { text: string };
      setPhase("idle");
      if (!body.text) {
        setError("Non ho capito: riprova parlando vicino al telefono.");
        return;
      }
      textCb.current(body.text);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Errore registrazione");
      setPhase("idle");
    } finally {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      stopping.current = false;
    }
  }, [recorder]);

  const start = useCallback(async () => {
    if (phase !== "idle") return;
    setError(null);
    floor.current = null;
    samples.current = [];
    spoke.current = false;
    if (IS_WEB) {
      const r = new WebRecorder();
      r.primeAudio();
      try {
        await r.start();
      } catch (e) {
        const { message, denied } = micErrorMessage(e);
        r.release();
        setBlocked(denied);
        setError(message);
        return;
      }
      web.current = r;
      r.onEnded = () => stop();
    } else {
      try {
        const perm = await getRecordingPermissionsAsync();
        if (!perm.granted) {
          if (perm.canAskAgain) {
            setExplain(true); // l'utente tocca "Consenti" -> askPermission()
            return;
          }
          setBlocked(true);
          setError("Il microfono è bloccato per DieselTech Pro. Apri Impostazioni → Autorizzazioni → Microfono → Consenti. Intanto puoi scrivere.");
          return;
        }
        setBlocked(false);
        await setAudioModeAsync({ playsInSilentMode: true, allowsRecording: true });
        await recorder.prepareToRecordAsync();
        recorder.record();
      } catch {
        setError("Impossibile avviare la registrazione, riprova");
        return;
      }
    }
    started.current = Date.now();
    lastLoud.current = Date.now();
    setPhase("listening");
    watchdog.current = setTimeout(() => stop(), MAX_MS);
  }, [phase, recorder, stop]);

  const askPermission = useCallback(async () => {
    setExplain(false);
    const perm = await AudioModule.requestRecordingPermissionsAsync();
    if (perm.granted) {
      setBlocked(false);
      setTimeout(() => startRef.current(), 100);
      return;
    }
    setBlocked(!perm.canAskAgain);
    setError(
      perm.canAskAgain
        ? "Senza microfono non posso ascoltarti. Tocca di nuovo il microfono per consentirlo, oppure scrivi."
        : "Il microfono è bloccato per DieselTech Pro. Apri Impostazioni → Autorizzazioni → Microfono → Consenti. Intanto puoi scrivere.",
    );
  }, []);
  const startRef = useRef(start);
  startRef.current = start;

  // livello del microfono nel browser
  useEffect(() => {
    if (!IS_WEB || phase !== "listening") return;
    const id = setInterval(() => setWebLevel(web.current?.level() ?? null), 100);
    return () => clearInterval(id);
  }, [phase]);

  // stop automatico dopo una pausa (rumore di fondo + 12 dB)
  useEffect(() => {
    if (phase !== "listening" || typeof level !== "number") return;
    const elapsed = Date.now() - started.current;
    if (elapsed < 400) return;
    if (floor.current === null) {
      samples.current.push(level);
      if (elapsed > 900) floor.current = Math.min(...samples.current, -45);
      return;
    }
    if (level > floor.current + 12) {
      spoke.current = true;
      lastLoud.current = Date.now();
    } else if (spoke.current && Date.now() - lastLoud.current > SILENCE_MS) {
      stop();
    }
  }, [level, phase, stop]);

  useEffect(
    () => () => {
      if (watchdog.current) clearTimeout(watchdog.current);
      web.current?.release();
    },
    [],
  );

  const heard = typeof level === "number" && floor.current !== null && level > floor.current + 12;
  return { phase, error, blocked, explain, askPermission, cancelExplain: () => setExplain(false), start, stop, level, heard, clearError: () => setError(null) };
}
