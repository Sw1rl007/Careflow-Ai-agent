import { NextResponse } from 'next/server';
import { groq, MODELS } from '@/lib/server/clients';
import { LANGUAGES } from '@/lib/triage/types';

export const maxDuration = 30;

const MAX_AUDIO_BYTES = 24 * 1024 * 1024; // Groq Whisper limit is 25MB

// Clinical context prompts bias Whisper toward medical vocabulary in the right script.
// Hindi/Hinglish MUST stay on language "hi" + this prompt to prevent Hinglish → Urdu-script fallback.
const PROMPTS: Record<string, string> = {
  hi: 'Yeh Hinglish mein medical symptoms hain jaise bukhar, dard, saans phoolna, aur chakkar aana.',
  en: 'Patient describing medical symptoms such as fever, chest pain, breathlessness and dizziness.',
  mr: 'रुग्ण लक्षणे सांगत आहे जसे ताप, पोटदुखी, उलटी, छातीत दुखणे.',
  gu: 'દર્દી તાવ, દુખાવો, ઉલટી અને શ્વાસ જેવા લક્ષણો વર્ણવે છે.',
  bn: 'রোগী জ্বর, ব্যথা, বমি ও শ্বাসকষ্টের মতো উপসর্গ বর্ণনা করছেন।',
  ta: 'நோயாளி காய்ச்சல், வலி, வாந்தி, மூச்சு திணறல் போன்ற அறிகுறிகளை விவரிக்கிறார்.',
  te: 'రోగి జ్వరం, నొప్పి, వాంతులు, శ్వాస ఆడకపోవడం వంటి లక్షణాలను వివరిస్తున్నారు.',
};

type Segment = { text?: string; avg_logprob?: number; no_speech_prob?: number; compression_ratio?: number };

// Phrases Whisper invents on silence or noise.
const PHANTOM = /^(thank you( for watching)?|thanks for watching|subscribe|please subscribe|bye|you|\.+|धन्यवाद|शुक्रिया)[.!\s]*$/i;

async function whisper(file: File, language: string | undefined) {
  const tr = await groq.audio.transcriptions.create(
    {
      file,
      model: MODELS.whisper,
      response_format: 'verbose_json',
      ...(language ? { language, prompt: PROMPTS[language] } : {}),
      temperature: 0,
    },
    { timeout: 25_000 },
  );
  const all: Segment[] = (tr as unknown as { segments?: Segment[] }).segments ?? [];
  // Drop segments that are almost certainly silence, and phantom phrases Whisper invents on silence.
  const segments = all.filter(seg => !((seg.no_speech_prob ?? 0) > 0.6 && (seg.avg_logprob ?? 0) < -0.8) && !PHANTOM.test((seg.text ?? '').trim()));
  let text = (all.length ? segments.map(seg => seg.text ?? '').join('') : tr.text ?? '').trim();
  if (PHANTOM.test(text)) text = '';
  // Confidence ≈ mean token probability, discounted by the probability of silence. Uncalibrated, used for flagging only.
  let confidence = text ? 0.75 : 0;
  if (segments.length) {
    const prob = segments.reduce((a, x) => a + Math.exp(Math.min(0, x.avg_logprob ?? -0.3)), 0) / segments.length;
    const speech = 1 - segments.reduce((a, x) => a + (x.no_speech_prob ?? 0), 0) / segments.length;
    confidence = Math.max(0, Math.min(1, prob * (0.5 + 0.5 * speech)));
  }
  return { text, segments, confidence, detected: (tr as unknown as { language?: string }).language };
}

// Hinglish speakers expect Roman script; with language "hi" Whisper often writes Devanagari. Transliterate, never translate.
async function toRomanHinglish(text: string): Promise<string | null> {
  try {
    const r = await groq.chat.completions.create(
      {
        model: MODELS.text,
        temperature: 0,
        max_completion_tokens: 600,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: 'Transliterate the user text from Devanagari into romanised Hinglish (Latin script), exactly as spoken. Keep English words in English. Do not translate, summarise, correct or add anything. Output only the transliterated text.' },
          { role: 'user', content: text },
        ],
      },
      { timeout: 8000, maxRetries: 0 },
    );
    const out = (r.choices[0]?.message?.content ?? '').trim();
    return out && !/[ऀ-ॿ]/.test(out) ? out : null;
  } catch {
    return null;
  }
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ success: false, error: 'Expected multipart form data with an audio file.' }, { status: 400 });
  }

  const file = form.get('file');
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ success: false, error: 'No audio was captured. Please try recording again.' }, { status: 400 });
  if (file.size > MAX_AUDIO_BYTES) return NextResponse.json({ success: false, error: 'Recording is too long. Please keep it under 10 minutes.' }, { status: 413 });
  if (file.size < 2000) return NextResponse.json({ success: false, error: 'Recording was too short to transcribe.' }, { status: 422 });

  const requested = String(form.get('language') || 'Hinglish');
  const whisperLang = LANGUAGES.find(l => l.value === requested)?.whisper ?? 'hi';

  const t0 = Date.now();
  try {
    // Pass 1: the selected language (Hindi/Hinglish stay pinned to "hi" with the clinical prompt).
    let best = await whisper(file, whisperLang);
    let autoLang: string | undefined;
    // Pass 2 (safety net): if pass 1 is weak — e.g. the patient spoke English or another language while
    // Hinglish was selected — re-run with automatic language detection and keep the more confident result.
    if (best.confidence < 0.65 || !best.text) {
      const auto = await whisper(file, undefined).catch(() => null);
      if (auto && auto.text && auto.confidence > best.confidence + 0.05) {
        best = auto;
        autoLang = auto.detected;
      }
    }
    let text = best.text;
    const { segments, confidence } = best;

    let original: string | undefined;
    if (requested === 'Hinglish' && !autoLang && /[ऀ-ॿ]/.test(text)) {
      const roman = await toRomanHinglish(text);
      if (roman) {
        original = text;
        text = roman;
      }
    }

    const warnings: string[] = [];
    if (!text) warnings.push('No speech detected — check the microphone and speak a little closer.');
    if (autoLang) warnings.push(`Detected ${autoLang} speech instead of ${requested} — transcribed in the detected language. Change the language selector if needed.`);
    if (original) warnings.push('Converted from Hindi script to Roman Hinglish — please check the wording.');
    if (confidence < 0.6) warnings.push('Low transcription confidence — please check the text.');
    if (whisperLang === 'hi' && /[؀-ۿ]/.test(text)) warnings.push('Transcript contains Urdu script — please verify or re-record.');
    if (segments.some(s => (s.compression_ratio ?? 0) > 2.4)) warnings.push('Possible repeated / hallucinated phrases detected.');

    return NextResponse.json({
      success: true,
      text,
      original_text: original,
      confidence: Number(confidence.toFixed(2)),
      language: requested,
      whisper_language: autoLang ?? whisperLang,
      warnings,
      latency_ms: Date.now() - t0,
    });
  } catch (error) {
    console.error('[transcribe] error', error);
    const status = (error as { status?: number })?.status;
    const msg = status === 429 ? 'Voice service is busy — please retry in a few seconds.' : 'Transcription failed. Please try again or type the symptoms.';
    return NextResponse.json({ success: false, error: msg, retryable: true }, { status: status === 429 ? 429 : 502 });
  }
}
