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

type Segment = { avg_logprob?: number; no_speech_prob?: number; compression_ratio?: number };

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
    const transcription = await groq.audio.transcriptions.create(
      {
        file,
        model: MODELS.whisper,
        response_format: 'verbose_json',
        language: whisperLang,
        prompt: PROMPTS[whisperLang],
        temperature: 0,
      },
      { timeout: 25_000 },
    );

    const text = (transcription.text ?? '').trim();
    const segments: Segment[] = ((transcription as unknown as { segments?: Segment[] }).segments) ?? [];

    // Confidence ≈ mean token probability, discounted by the probability of silence. Uncalibrated, used for flagging only.
    let confidence = 0.75;
    if (segments.length) {
      const prob = segments.reduce((a, s) => a + Math.exp(Math.min(0, s.avg_logprob ?? -0.3)), 0) / segments.length;
      const speech = 1 - segments.reduce((a, s) => a + (s.no_speech_prob ?? 0), 0) / segments.length;
      confidence = Math.max(0, Math.min(1, prob * (0.5 + 0.5 * speech)));
    }

    const warnings: string[] = [];
    if (!text) warnings.push('No speech detected.');
    if (confidence < 0.6) warnings.push('Low transcription confidence — please check the text.');
    if (whisperLang === 'hi' && /[؀-ۿ]/.test(text)) warnings.push('Transcript contains Urdu script — please verify or re-record.');
    if (segments.some(s => (s.compression_ratio ?? 0) > 2.4)) warnings.push('Possible repeated / hallucinated phrases detected.');

    return NextResponse.json({
      success: true,
      text,
      confidence: Number(confidence.toFixed(2)),
      language: requested,
      whisper_language: whisperLang,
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
