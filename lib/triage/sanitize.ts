// Defensive parsing of LLM output. Never trust the model's JSON shape.
import type { Conflict, Pathway, RedFlag, TimelineEvent } from './types';

export interface ModelTriage {
  chief_complaint: string;
  translation_en: string;
  translation_confidence: 'high' | 'medium' | 'low';
  timeline: TimelineEvent[];
  red_flags: RedFlag[];
  esi_level: number | null;
  esi_rationale: string;
  routing_pathways: Pathway[];
  recommended_action: string;
  conflicts: Conflict[];
  missing_info: string[];
  follow_up_questions: string[];
  follow_up_questions_en: string[];
  draft_note: string;
  uncertainty: { level: 'low' | 'medium' | 'high'; reasons: string[] };
}

/** Extract the first balanced JSON object from arbitrary model text (handles ```json fences, <think> blocks, trailing prose). */
export function extractJson(raw: string | null | undefined): unknown {
  if (!raw) return null;
  const cleaned = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/```(?:json)?/gi, '');
  try {
    return JSON.parse(cleaned);
  } catch {
    /* fall through to brace scan */
  }
  const start = cleaned.indexOf('{');
  if (start < 0) return null;
  let depth = 0;
  let inStr = false;
  for (let i = start; i < cleaned.length; i++) {
    const c = cleaned[i];
    if (inStr) {
      if (c === '\\') i++;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') inStr = true;
    else if (c === '{') depth++;
    else if (c === '}' && --depth === 0) {
      try {
        return JSON.parse(cleaned.slice(start, i + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

const str = (v: unknown, max = 600): string => (typeof v === 'string' ? v.trim().slice(0, max) : typeof v === 'number' ? String(v) : '');
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
// Models sometimes return a list as one string ("1. … 2. …" or "a, b, c") — split it instead of dropping it.
function splitListString(s: string, splitCommas: boolean): string[] {
  const numbered = s.split(/(?:^|\s)(?:\d{1,2}[.)]|[-•*])\s+/).map(x => x.trim()).filter(Boolean);
  if (numbered.length > 1) return numbered;
  const lines = s.split(/\n+/).map(x => x.trim()).filter(Boolean);
  if (lines.length > 1) return lines;
  if (splitCommas) {
    const parts = s.split(/[;,](?![^(]*\))/).map(x => x.trim()).filter(Boolean);
    // Only treat as a list when it looks like one — never shred a prose sentence.
    if (parts.length > 1 && parts.every(p => p.length <= 60 && !/^(or|and)\b/i.test(p))) return parts;
    return [s.trim()];
  }
  return s.split(/(?<=[?？।])\s+/).map(x => x.trim()).filter(Boolean);
}

const strList = (v: unknown, maxItems = 8, splitCommas = false): string[] =>
  (typeof v === 'string' ? splitListString(v, splitCommas) : arr(v))
    .map(x => (typeof x === 'string' ? x : str((x as Record<string, unknown>)?.question ?? (x as Record<string, unknown>)?.text)))
    .map(s => s.trim())
    .filter(s => s && !/^(none( identified| reported| noted)?|nil|n\/?a|not applicable|-+)\.?$/i.test(s))
    .slice(0, maxItems);
const level = (v: unknown, fallback: 'high' | 'medium' | 'low'): 'high' | 'medium' | 'low' => {
  const s = str(v).toLowerCase();
  return s === 'high' || s === 'medium' || s === 'low' ? s : fallback;
};

export function clampEsi(v: unknown): number | null {
  const n = typeof v === 'string' ? parseInt(v.replace(/\D/g, ''), 10) : typeof v === 'number' ? Math.round(v) : NaN;
  return Number.isFinite(n) && n >= 1 && n <= 5 ? n : null;
}

export function sanitizeModelTriage(input: unknown, validSourceIds: string[]): ModelTriage {
  const o = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  const sid = (v: unknown) => {
    const s = str(v, 12);
    return validSourceIds.includes(s) ? s : undefined;
  };

  const pathways: Pathway[] = arr(o.routing_pathways ?? o.clinical_pathways)
    .map(p => {
      const r = (p ?? {}) as Record<string, unknown>;
      const rel = Number(r.relevance ?? r.confidence);
      return { name: str(r.name, 120), relevance: Number.isFinite(rel) ? Math.max(0, Math.min(100, Math.round(rel))) : 0 };
    })
    .filter(p => p.name)
    .slice(0, 4);

  const unc = (o.uncertainty ?? {}) as Record<string, unknown>;

  return {
    chief_complaint: str(o.chief_complaint, 240) || 'Not determined — clinician review required',
    translation_en: str(o.translation_en, 2000),
    translation_confidence: level(o.translation_confidence, 'medium'),
    timeline: arr(o.timeline)
      .map(t => {
        const r = (t ?? {}) as Record<string, unknown>;
        return { when: str(r.when, 80), event: str(r.event, 200), source_id: sid(r.source_id) };
      })
      .filter(t => t.event)
      .slice(0, 10),
    red_flags: arr(o.red_flags)
      .map(f => {
        const r = (f ?? {}) as Record<string, unknown>;
        return { label: str(r.label ?? r.flag, 140), origin: 'ai' as const, source_id: sid(r.source_id), excerpt: str(r.excerpt, 240) || undefined };
      })
      .filter(f => f.label)
      .slice(0, 8),
    esi_level: clampEsi(o.esi_level),
    esi_rationale: str(o.esi_rationale, 600),
    routing_pathways: pathways,
    recommended_action: str(o.recommended_action, 240),
    conflicts: arr(o.conflicts)
      .map(c => {
        const r = (c ?? {}) as Record<string, unknown>;
        return {
          kind: 'conflict' as const,
          flag: str(r.flag, 140),
          detail: str(r.detail, 400) || undefined,
          source_ids: [...new Set(arr(r.source_ids).map(sid).filter((x): x is string => !!x))],
        };
      })
      .filter(c => c.flag)
      .slice(0, 6),
    missing_info: strList(o.missing_info, 8, true),
    follow_up_questions: strList(o.follow_up_questions, 5),
    follow_up_questions_en: strList(o.follow_up_questions_en, 5),
    draft_note: str(o.draft_note, 3000),
    uncertainty: { level: level(unc.level, 'medium'), reasons: strList(unc.reasons, 5) },
  };
}
