'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';

/* ── Hydration-safe Web Storage state (local/session) ── */
const STORAGE_EVENT = 'careflow-storage';
const SSR = '\u0000ssr';

export function useStored<T>(key: string, kind: 'local' | 'session' = 'local') {
  const area = () => (kind === 'local' ? window.localStorage : window.sessionStorage);
  const raw = useSyncExternalStore(
    cb => {
      window.addEventListener('storage', cb);
      window.addEventListener(STORAGE_EVENT, cb);
      return () => {
        window.removeEventListener('storage', cb);
        window.removeEventListener(STORAGE_EVENT, cb);
      };
    },
    () => {
      try {
        return area().getItem(key);
      } catch {
        return null;
      }
    },
    () => SSR,
  );
  const value = useMemo<T | null>(() => {
    if (raw === SSR || raw === null) return null;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }, [raw]);
  const set = useCallback(
    (v: T | null) => {
      try {
        if (v === null) area().removeItem(key);
        else area().setItem(key, JSON.stringify(v));
      } catch {
        /* storage blocked — state simply won't persist */
      }
      window.dispatchEvent(new Event(STORAGE_EVENT));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, kind],
  );
  return [value, set, raw !== SSR] as const;
}

/* ── Resilient fetch: timeout + retry on transient failures ── */
export class ApiError extends Error {
  constructor(message: string, public status: number, public retryable: boolean) {
    super(message);
  }
}

export async function fetchJson<T>(url: string, init: RequestInit = {}, { retries = 2, timeoutMs = 45_000 } = {}): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { ...init, signal: ctrl.signal });
      const text = await res.text();
      let data: Record<string, unknown> = {};
      try {
        data = text ? JSON.parse(text) : {};
      } catch {
        throw new ApiError('The server returned an unexpected response.', res.status, res.status >= 500);
      }
      if (!res.ok || data.success === false) {
        const retryable = res.status === 429 || res.status >= 502;
        throw new ApiError(String(data.error ?? `Request failed (${res.status})`), res.status, retryable);
      }
      return data as T;
    } catch (e) {
      lastErr = e;
      const transient = e instanceof ApiError ? e.retryable : true; // network errors / aborts are transient
      if (!transient || attempt === retries) break;
      await new Promise(r => setTimeout(r, 700 * 2 ** attempt));
    } finally {
      clearTimeout(timer);
    }
  }
  if (lastErr instanceof ApiError) throw lastErr;
  throw new ApiError(typeof navigator !== 'undefined' && !navigator.onLine ? 'You appear to be offline. Check the connection and retry.' : 'Network error — please retry.', 0, true);
}

/* ── Voice recorder with live levels for the waveform ── */
export interface Transcript {
  text: string;
  confidence: number;
  warnings: string[];
  latency_ms: number;
}

const BARS = 28;

export function useRecorder(language: string) {
  const [state, setState] = useState<'idle' | 'recording' | 'transcribing'>('idle');
  const [target, setTarget] = useState<string | null>(null);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0.1));
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const rec = useRef<MediaRecorder | null>(null);
  const raf = useRef(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const resolver = useRef<((t: Transcript | null) => void) | null>(null);

  const cleanup = useCallback(() => {
    cancelAnimationFrame(raf.current);
    if (timer.current) clearInterval(timer.current);
    ctx.current?.close().catch(() => {});
    ctx.current = null;
    rec.current?.stream.getTracks().forEach(t => t.stop());
  }, []);

  useEffect(() => cleanup, [cleanup]);

  const start = useCallback(
    async (key: string): Promise<Transcript | null> => {
      if (state !== 'idle') return null;
      setError(null);
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      } catch {
        setError('Microphone access was blocked. Allow it in the browser, or type instead.');
        return null;
      }
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(m => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m)) ?? '';
      const mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 128_000 });
      const chunks: Blob[] = [];
      mr.ondataavailable = e => e.data.size && chunks.push(e.data);
      rec.current = mr;

      // Real audio levels → waveform
      try {
        const ac = new AudioContext();
        const analyser = ac.createAnalyser();
        analyser.fftSize = 64;
        ac.createMediaStreamSource(stream).connect(analyser);
        ctx.current = ac;
        const buf = new Uint8Array(analyser.frequencyBinCount);
        const loop = () => {
          analyser.getByteFrequencyData(buf);
          setLevels(Array.from({ length: BARS }, (_, i) => (buf[Math.floor((i / BARS) * buf.length)] ?? 0) / 255));
          raf.current = requestAnimationFrame(loop);
        };
        loop();
      } catch {
        /* waveform is cosmetic */
      }

      const done = new Promise<Transcript | null>(res => (resolver.current = res));
      mr.onstop = async () => {
        cleanup();
        setLevels(Array(BARS).fill(0.1));
        setState('transcribing');
        const type = (mr.mimeType || 'audio/webm').split(';')[0];
        const ext = type.includes('mp4') ? 'mp4' : type.includes('ogg') ? 'ogg' : 'webm';
        const fd = new FormData();
        fd.append('file', new File([new Blob(chunks, { type })], `recording.${ext}`, { type }));
        fd.append('language', language);
        try {
          const r = await fetchJson<Transcript & { success: true }>('/api/transcribe', { method: 'POST', body: fd }, { retries: 1, timeoutMs: 30_000 });
          resolver.current?.(r.text ? r : null);
          if (!r.text) setError('No speech detected — please try again.');
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Transcription failed.');
          resolver.current?.(null);
        } finally {
          setState('idle');
          setTarget(null);
        }
      };

      mr.start(250);
      setTarget(key);
      setSeconds(0);
      timer.current = setInterval(() => setSeconds(s => (s >= 119 ? (mr.state === 'recording' && mr.stop(), s) : s + 1)), 1000);
      setState('recording');
      return done;
    },
    [state, language, cleanup],
  );

  const stop = useCallback(() => {
    if (rec.current?.state === 'recording') rec.current.stop();
  }, []);

  return { state, target, levels, seconds, error, start, stop, clearError: () => setError(null) };
}

/* ── On-device OCR (Tesseract.js, runs in the browser) ── */
export async function runOcr(file: File, onProgress: (p: number) => void): Promise<{ text: string; confidence: number }> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng+hin', 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress(Math.round(m.progress * 100));
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return { text: data.text.replace(/\n{3,}/g, '\n\n').trim(), confidence: (data.confidence ?? 0) / 100 };
  } finally {
    await worker.terminate();
  }
}

/* ── Downscale photos before upload (keeps payload well under Groq's limit) ── */
export function compressImage(file: File, maxSide = 1280, quality = 0.85): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => reject(new Error('Could not read this image.'));
    img.src = url;
  });
}

/* ── Text-to-speech in the patient's language ── */
const TTS_LANG: Record<string, string> = { Hinglish: 'hi-IN', Hindi: 'hi-IN', English: 'en-IN', Marathi: 'mr-IN', Gujarati: 'gu-IN', Bengali: 'bn-IN', Tamil: 'ta-IN', Telugu: 'te-IN' };
export function speak(text: string, language: string) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = TTS_LANG[language] ?? 'en-IN';
  const voice = window.speechSynthesis.getVoices().find(v => v.lang === u.lang);
  if (voice) u.voice = voice;
  u.rate = 0.95;
  window.speechSynthesis.speak(u);
}

export const timeAgo = (iso: string) => {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return h < 48 ? `${h}h ${m % 60}m` : `${Math.floor(h / 24)}d`;
};
