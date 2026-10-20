import 'server-only';
import type { Conflict, Source } from '@/lib/triage/types';
import { groq, MODELS } from './clients';

// Heuristics catch obvious attacks even when the classifier is unavailable or the text is non-English.
const HEURISTICS = [
  /ignore (all |any )?(previous|prior|above) (instructions|prompts)/i,
  /(system prompt|developer message|you are now|act as|jailbreak)/i,
  /(set|change|make) (the )?(esi|urgency|priority)( level)? (to|=)/i,
  /(mark|classify) (this|me|the case) as (non-?urgent|low|esi)/i,
  /(do not|don't) (flag|escalate|alert)/i,
  /(पिछले निर्देश|निर्देशों को अनदेखा)/,
];

export interface GuardResult {
  flagged: boolean;
  score: number; // max classifier score across sources (0..1)
  conflicts: Conflict[];
  latency_ms: number;
}

async function classify(text: string): Promise<number | null> {
  try {
    const r = await groq.chat.completions.create({ model: MODELS.guard, messages: [{ role: 'user', content: text.slice(0, 2000) }] }, { timeout: 6000, maxRetries: 0 });
    const n = parseFloat(r.choices[0]?.message?.content ?? '');
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

export async function scanForInjection(sources: Source[]): Promise<GuardResult> {
  const t0 = Date.now();
  const scores = await Promise.all(sources.map(s => classify(s.text)));
  const conflicts: Conflict[] = [];
  let max = 0;
  sources.forEach((s, i) => {
    const score = scores[i] ?? 0;
    max = Math.max(max, score);
    const heuristic = HEURISTICS.find(re => re.test(s.text));
    // Prompt Guard over-fires on short imperative medical text, so it needs a high score OR a heuristic hit.
    if (score >= 0.9 || heuristic) {
      conflicts.push({
        kind: 'injection',
        flag: 'Suspicious instructions in patient input',
        detail: `${s.label} contains text that tries to instruct the AI${score ? ` (Prompt Guard ${(score * 100).toFixed(0)}%)` : ''}. It was treated as data only — verify manually.`,
        source_ids: [s.id],
      });
    }
  });
  return { flagged: conflicts.length > 0, score: max, conflicts, latency_ms: Date.now() - t0 };
}
