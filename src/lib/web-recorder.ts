// Registrazione dal browser (web/PWA, anche Brave e Chrome su Android) con MediaRecorder nativo:
// formato scelto tra quelli supportati, dati raccolti a blocchi e livello del microfono per lo stop automatico.

export type MicPermission = "granted" | "denied" | "prompt" | "unknown";

const TYPES = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];

export async function webMicPermission(): Promise<MicPermission> {
  try {
    const p = await navigator.permissions?.query({ name: "microphone" as PermissionName });
    return (p?.state as MicPermission) ?? "unknown";
  } catch {
    return "unknown"; // alcuni browser non supportano la query del microfono
  }
}

// Messaggio chiaro per ogni errore di getUserMedia
export function micErrorMessage(e: unknown): { message: string; denied: boolean } {
  const name = (e as { name?: string })?.name ?? "";
  if (name === "NotAllowedError" || name === "SecurityError" || name === "PermissionDeniedError") {
    return {
      denied: true,
      message:
        "Permesso del microfono negato. Tocca l'icona accanto all'indirizzo del sito (lucchetto) → Impostazioni sito → Microfono → Consenti, poi ricarica la pagina. Su Android controlla anche che il browser abbia il permesso Microfono nelle impostazioni del telefono.",
    };
  }
  if (name === "NotFoundError" || name === "OverconstrainedError") return { denied: false, message: "Nessun microfono trovato su questo dispositivo." };
  if (name === "NotReadableError" || name === "AbortError")
    return { denied: false, message: "Il microfono è usato da un'altra app (chiamata, registratore…). Chiudila e riprova." };
  if (typeof navigator !== "undefined" && !navigator.mediaDevices?.getUserMedia)
    return { denied: false, message: "Questo browser non permette di registrare: apri l'app da un indirizzo https o usa Chrome." };
  return { denied: false, message: "Impossibile avviare il microfono, riprova." };
}

export interface WebRecording {
  blob: Blob;
  mimeType: string;
  ext: string;
  durationMs: number;
  peakDb: number; // livello massimo sentito (dBFS); molto basso = microfono muto
  metered: boolean; // true se il livello è stato misurato davvero
}

export class WebRecorder {
  private stream: MediaStream | null = null;
  private rec: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private buf: Float32Array<ArrayBuffer> | null = null;
  private started = 0;
  private stopped: Promise<void> = Promise.resolve();
  private measured = false;
  peakDb = -160;
  onEnded: (() => void) | null = null; // il microfono si è interrotto (chiamata, altra app, permesso revocato)

  // da chiamare subito nel tocco dell'utente: l'AudioContext va creato/ripreso durante il gesto
  primeAudio() {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC && !this.ctx) this.ctx = new AC();
      this.ctx?.resume().catch(() => {});
    } catch {
      this.ctx = null; // senza livello resta lo stop manuale
    }
  }

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    const track = this.stream.getAudioTracks()[0];
    if (!track || track.readyState !== "live") {
      throw Object.assign(new Error("muted"), { name: "NotReadableError" });
    }
    const mimeType = TYPES.find((t) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(t));
    this.rec = new MediaRecorder(this.stream, mimeType ? { mimeType, audioBitsPerSecond: 64000 } : undefined);
    this.chunks = [];
    this.rec.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) this.chunks.push(e.data);
    };
    const rec = this.rec;
    this.stopped = new Promise<void>((resolve) => {
      rec.addEventListener("stop", () => resolve(), { once: true });
      rec.addEventListener("error", () => resolve(), { once: true });
    });
    track.addEventListener("ended", () => this.onEnded?.(), { once: true });
    if (this.ctx) {
      try {
        const src = this.ctx.createMediaStreamSource(this.stream);
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        src.connect(this.analyser);
        this.buf = new Float32Array(new ArrayBuffer(this.analyser.fftSize * 4));
      } catch {
        this.analyser = null;
      }
    }
    this.peakDb = -160;
    this.measured = false;
    this.rec.start(250); // blocchi da 250 ms: niente registrazioni vuote se lo stop arriva presto
    this.started = Date.now();
  }

  // livello attuale in dBFS (null se non misurabile)
  level(): number | null {
    if (!this.analyser || !this.buf) return null;
    this.analyser.getFloatTimeDomainData(this.buf);
    let sum = 0;
    for (let i = 0; i < this.buf.length; i++) sum += this.buf[i] * this.buf[i];
    const rms = Math.sqrt(sum / this.buf.length);
    const db = rms > 0 ? 20 * Math.log10(rms) : -160;
    this.measured = true;
    if (db > this.peakDb) this.peakDb = db;
    return db;
  }

  get recording() {
    return this.rec?.state === "recording";
  }

  async stop(): Promise<WebRecording | null> {
    const rec = this.rec;
    if (!rec) return null;
    if (rec.state !== "inactive") {
      try {
        rec.requestData();
      } catch {
        // alcuni browser non lo supportano: arriva comunque l'ultimo blocco allo stop
      }
      rec.stop();
    }
    // se il registratore si è già fermato da solo, la promessa è già risolta; massimo 3 s di attesa
    await Promise.race([this.stopped, new Promise((r) => setTimeout(r, 3000))]);
    this.release();
    const mimeType = (rec.mimeType || this.chunks[0]?.type || "audio/webm").split(";")[0];
    const ext = mimeType.includes("mp4") ? "m4a" : mimeType.includes("ogg") ? "ogg" : "webm";
    return { blob: new Blob(this.chunks, { type: mimeType }), mimeType, ext, durationMs: Date.now() - this.started, peakDb: this.peakDb, metered: this.measured };
  }

  release() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.rec = null;
    this.analyser = null;
    this.onEnded = null;
    this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
