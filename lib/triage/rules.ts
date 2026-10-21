// Deterministic safety layer. Runs on every case, independent of the LLM.
// Rules can only ESCALATE urgency (lower ESI number) — they never downgrade the model.
import type { Conflict, RedFlag, Source } from './types';

export const RULES_VERSION = 'careflow-rules-1.2';

interface Rule {
  id: string;
  label: string;
  esi: number;
  patterns: RegExp[];
}

// English + romanised Hinglish + Devanagari (Hindi/Marathi) + a few other Indic scripts.
const RULES: Rule[] = [
  {
    id: 'unresponsive',
    label: 'Unresponsive / not breathing',
    esi: 1,
    patterns: [/\b(unresponsive|not breathing|no pulse|cardiac arrest)\b/i, /(saans nahi le raha|hosh nahi aa raha)/i, /(सांस नहीं ले रहा|होश नहीं)/],
  },
  {
    id: 'chest_pain',
    label: 'Chest pain / pressure',
    esi: 2,
    patterns: [
      /\bchest\s+(pain|tightness|pressure|heaviness)\b/i,
      /\b(pain|pressure|tightness)\s+in\s+(my\s+|the\s+)?chest\b/i,
      /\b(chest|seen[ae]|chhati|chati)\s+(me|mein|mai|main)\s+(\w+\s+){0,3}(dard|pain|bhari|jalan)/i,
      /(सीने|छाती)\s*(में|मे)\s*(\S+\s+){0,2}(दर्द|भारीपन)/,
      /छातीत\s*(\S+\s+){0,2}दुख/,
      /নেঞ্চে ব্যথা|বুকে ব্যথা|நெஞ்சு வலி|ఛాతీ నొప్పి|છાતીમાં દુખાવો/,
    ],
  },
  {
    id: 'breathing',
    label: 'Breathing difficulty',
    esi: 2,
    patterns: [
      /\b(short(ness)? of breath|can'?t breathe|difficulty breathing|breathless(ness)?|gasping)\b/i,
      /\bsaa?ns\s+(\w+\s+){0,2}(phool|fool|nahi|lene\s+me|ruk)/i,
      /(सांस|साँस|श्वास)\s*(\S+\s+){0,2}(फूल|लेने में|नहीं|त्रास)/,
      /மூச்சு திணறல்|శ్వాస ఆడట|শ্বাসকষ্ট|શ્વાસ/,
    ],
  },
  {
    id: 'stroke',
    label: 'Possible stroke signs (FAST)',
    esi: 2,
    patterns: [
      /\b(face\s+droop|slurred\s+speech|weakness\s+on\s+one\s+side|one\s+side\s+(of\s+(my|the)\s+body\s+)?(weak|numb)|sudden\s+numbness)\b/i,
      /\b(lakwa|laqwa|muh\s+tedha|zubaan\s+ladkhada)/i,
      /(लकवा|मुंह टेढ़ा|बोलने में (दिक्कत|परेशानी)|एक तरफ (कमजोरी|सुन्न))/,
    ],
  },
  {
    id: 'seizure_lol',
    label: 'Seizure / loss of consciousness',
    esi: 2,
    patterns: [/\b(seizure|convulsion|fits|having a fit|fainted|passed out|unconscious|blacked out)\b/i, /\b(behosh|mirgi|daura\s+pada|chakkar\s+kha\s+ke\s+gir)/i, /(बेहोश|दौरा|मिर्गी|बेशुद्ध)/],
  },
  {
    id: 'bleeding',
    label: 'Severe bleeding / blood in vomit or stool',
    esi: 2,
    patterns: [/\b(heavy bleeding|bleeding (won'?t|will not|doesn'?t) stop|vomit(ing)? blood|blood in (vomit|stool)|coughing (up )?blood)\b/i, /\b(khoon\s+(ki\s+)?(ulti|bah|ruk\s+nahi))/i, /(खून की उल्टी|खून (बह|रुक नहीं)|रक्तस्राव)/],
  },
  {
    id: 'self_harm',
    label: 'Self-harm / suicidal ideation',
    esi: 2,
    patterns: [/\b(suicid\w*|kill myself|end my life|self[- ]harm)\b/i, /\b(marna\s+chahta|marna\s+chahti|jeena\s+nahi\s+chahta)/i, /(आत्महत्या|मरना चाहत|जीना नहीं चाहत)/],
  },
  {
    id: 'anaphylaxis',
    label: 'Possible anaphylaxis (airway swelling)',
    esi: 2,
    patterns: [/\b(throat (is )?(swelling|closing)|swollen (lips|tongue)|tongue swelling)\b/i, /(gala\s+band|honth\s+suj)/i, /(गला बंद|होंठ सूज)/],
  },
  {
    id: 'pregnancy_bleed',
    label: 'Bleeding / severe pain in pregnancy',
    esi: 2,
    patterns: [/\bpregnan\w*[^.]{0,60}(bleed|pain)/i, /(garbh|pregnant)[^.]{0,40}(khoon|dard)/i, /(गर्भ|प्रेग्नेंट)[^।]{0,40}(खून|दर्द|रक्तस्राव|दुख)/],
  },
  {
    id: 'pregnancy_abdo',
    label: 'Abdominal / pelvic pain with possible pregnancy',
    esi: 3,
    patterns: [
      /\b(abdominal|pelvic|lower (belly|stomach|abdomen)|stomach)\s+pain[^.]{0,80}pregnan/i,
      /pregnan\w*[^.]{0,80}(abdominal|pelvic|stomach|lower (belly|abdomen))\s*pain/i,
      /(garbh|pregnant)[^.]{0,60}pet\s+(me|mein)\s+dard|pet\s+(me|mein)\s+dard[^.]{0,60}(garbh|pregnant)/i,
    ],
  },
  {
    id: 'severe_abdo',
    label: 'Severe abdominal pain',
    esi: 3,
    patterns: [
      /\b(severe|intense|unbearable|worst)\s+(abdominal|stomach|belly|tummy)\s+pain\b/i,
      /\bpet\s+(me|mein|mai)\s+(bahut|bohot|bahot|tez|zor)\s+(se\s+)?dard/i,
      /पेट\s*में\s*(बहुत|तेज)\s*(\S+\s+)?दर्द/,
      /पोटात[^।.]{0,40}(प्रचंड|खूप|जोरात)\s*दुख/,
    ],
  },
  {
    id: 'head_injury',
    label: 'Head injury',
    esi: 3,
    patterns: [/\b(head injury|hit (my|his|her) head|fell on (my|his|her) head)\b/i, /\bsir\s+(pe|par|me)\s+chot/i, /सिर\s*(पर|में)\s*चोट/],
  },
  {
    id: 'high_fever',
    label: 'Very high fever reported',
    esi: 3,
    patterns: [/\b(10[3-6](\.\d)?\s*°?\s*f|(39\.[5-9]|4[0-2](\.\d)?)\s*°?\s*c)\b/i, /\b(tez|bahut\s+tez)\s+bukhar/i, /तेज़?\s*बुखार/, /(तेज|खूप|जास्त)\s*ताप/, /(அதிக|கடுமையான)\s*காய்ச்சல்/, /(খুব|প্রচণ্ড|তীব্র)\s*জ্বর/],
  },
];

// Vital-sign thresholds — mainly hit by OCR'd lab/vitals reports.
const VITALS: { label: string; esi: number; re: RegExp; test: (n: number[]) => boolean }[] = [
  { label: 'Low SpO₂ (< 92%)', esi: 2, re: /(?:\b[s5]\s?[p0]\s?[o0]\s?2\b|\bo2\s*sat(?:uration)?|\boxygen(?:\s+saturation)?)\s*[:=\-]?\s*(\d{2,3})\s*%?/i, test: ([v]) => v > 50 && v < 92 },
  { label: 'Very high blood pressure (≥ 180 systolic)', esi: 2, re: /\b(?:bp|blood pressure)\s*[:=\-]?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i, test: ([s, d]) => s >= 180 || d >= 120 },
  { label: 'Very low blood pressure (< 90 systolic)', esi: 2, re: /\b(?:bp|blood pressure)\s*[:=\-]?\s*(\d{2,3})\s*\/\s*(\d{2,3})/i, test: ([s]) => s < 90 && s > 40 },
  { label: 'Heart rate ≥ 130 bpm', esi: 2, re: /\b(?:hr|heart rate|pulse)\s*[:=\-]?\s*(\d{2,3})\s*(?:bpm|\/min)?/i, test: ([v]) => v >= 130 },
  { label: 'Blood glucose < 60 mg/dL', esi: 2, re: /\b(?:rbs|fbs|glucose|sugar)\s*[:=\-]?\s*(\d{2,3})\s*mg/i, test: ([v]) => v < 60 },
];

function excerptAround(text: string, index: number, len: number) {
  const start = Math.max(0, index - 40);
  const end = Math.min(text.length, index + len + 40);
  return (start > 0 ? '…' : '') + text.slice(start, end).trim() + (end < text.length ? '…' : '');
}

export function runRedFlagRules(sources: Source[], age: number | null): RedFlag[] {
  const flags: RedFlag[] = [];
  const seen = new Set<string>();

  for (const src of sources) {
    for (const rule of RULES) {
      if (seen.has(rule.id)) continue;
      for (const p of rule.patterns) {
        const m = p.exec(src.text);
        if (m) {
          seen.add(rule.id);
          flags.push({ label: rule.label, origin: 'rule', esi_floor: rule.esi, source_id: src.id, excerpt: excerptAround(src.text, m.index, m[0].length) });
          break;
        }
      }
    }
    for (const v of VITALS) {
      if (seen.has(v.label)) continue;
      const m = v.re.exec(src.text);
      if (m && v.test(m.slice(1).map(Number))) {
        seen.add(v.label);
        flags.push({ label: v.label, origin: 'rule', esi_floor: v.esi, source_id: src.id, excerpt: excerptAround(src.text, m.index, m[0].length) });
      }
    }
  }

  const allText = sources.map(s => s.text).join(' ');
  if (age !== null && age < 1 && /(fever|bukhar|बुखार|ताप)/i.test(allText) && !seen.has('infant_fever')) {
    flags.push({ label: 'Fever in an infant (< 1 year)', origin: 'rule', esi_floor: 2, source_id: sources[0]?.id });
  }
  return flags;
}

export function rulesEsiFloor(flags: RedFlag[]): number | null {
  const floors = flags.map(f => f.esi_floor).filter((n): n is number => typeof n === 'number');
  return floors.length ? Math.min(...floors) : null;
}

const DURATION_RE = /(\d+\s*(min|minute|hour|hr|day|week|month|year|ghant|din|hafte|hafta|mahin|saal)|since|yesterday|today|last night|kal|parso|subah|raat|से\s|दिन|घंटे|हफ्ते|महीने|काल|रात्री|पासून|सकाळ)/i;
const MEDS_RE = /(medic|tablet|dawai|dawa|goli|दवा|गोली|औषध|insulin|inhaler|no meds|not taking)/i;
const ALLERGY_RE = /(allerg|एलर्जी|ऍलर्जी)/i;

export function deterministicMissingInfo(sources: Source[], age: number | null, gender: string): string[] {
  const text = sources.map(s => s.text).join(' ');
  const missing: string[] = [];
  if (!DURATION_RE.test(text)) missing.push('Onset / duration of symptoms not stated');
  if (!MEDS_RE.test(text)) missing.push('Current medications not stated');
  if (!ALLERGY_RE.test(text)) missing.push('Allergy status not stated');
  if (age === null) missing.push('Age not provided');
  if (!gender) missing.push('Sex not provided');
  return missing;
}

export function deterministicConflicts(sources: Source[], patient: { name: string; age: number | null; gender: string }): Conflict[] {
  const out: Conflict[] = [];
  for (const src of sources) {
    // Age stated in narrative/report vs. form
    const ageMatch = /\b(?:i am|i'm|age[:\s]*|aged)\s*(\d{1,3})\b|\b(\d{1,3})\s*(?:years? old|yrs?|saal|वर्ष|साल)\b/i.exec(src.text);
    const stated = ageMatch ? Number(ageMatch[1] ?? ageMatch[2]) : null;
    if (stated && patient.age !== null && stated < 120 && Math.abs(stated - patient.age) > 2) {
      out.push({ kind: 'conflict', flag: 'Age mismatch', detail: `Form says ${patient.age}, ${src.label} mentions ${stated}.`, source_ids: [src.id] });
    }
    if (/^male$/i.test(patient.gender) && /(pregnan\w*|garbhvati|गर्भवती|\bperiods?\b|menstrua\w*)/i.test(src.text)) {
      out.push({ kind: 'conflict', flag: 'Sex / symptom mismatch', detail: `Registered as male, but ${src.label} mentions pregnancy or menstruation.`, source_ids: [src.id] });
    }
    // Report patient name vs. registered name
    if (src.type === 'report') {
      const nm = /(?:patient(?:'s)?\s*name|name)\s*[:\-]\s*([A-Za-z][A-Za-z .]{2,40})/i.exec(src.text);
      if (nm && patient.name) {
        const reportTokens = nm[1].toLowerCase().split(/\s+/).filter(t => t.length > 2);
        const formTokens = patient.name.toLowerCase().split(/\s+/);
        if (reportTokens.length && !reportTokens.some(t => formTokens.includes(t))) {
          out.push({ kind: 'conflict', flag: 'Report name does not match patient', detail: `Report shows "${nm[1].trim()}", registered patient is "${patient.name}".`, source_ids: [src.id] });
        }
      }
    }
    if (typeof src.confidence === 'number' && src.confidence < 0.6) {
      const what = src.type === 'report' || src.type === 'image' ? 'Report is hard to read' : 'Low-confidence transcription';
      out.push({ kind: 'low_confidence', flag: what, detail: `${src.label}: ${(src.confidence * 100).toFixed(0)}% confidence — verify with patient before relying on it.`, source_ids: [src.id] });
    }
    if (src.type === 'voice' && /[؀-ۿ]/.test(src.text)) {
      out.push({ kind: 'low_confidence', flag: 'Transcript fell back to Urdu script', detail: `${src.label} contains Perso-Arabic script; re-record or verify the wording.`, source_ids: [src.id] });
    }
  }
  return out;
}

// Non-diagnostic output guardrail: strip diagnosis / prescription language from model text.
const LEAK_RE = /(\b(suggestive of|consistent with|indicative of|suspected|probable|likely|red flags? for|signs of)\s+(an?\s+)?(acute coronary syndrome|acs|myocardial infarction|mi|heart attack|appendicitis|dengue|malaria|typhoid|pneumonia|tuberculosis|covid|sepsis|meningitis|cholecystitis|pancreatitis|angina)\b|\byou (have|are suffering from)\b|\bdiagnos(is|ed) (of|with|as)\b|\bconfirmed (case of )?\w+itis\b|\bprescri(be|bed|ption)\b|\b(take|give|start|administer|recommend(ed)?|advise[d]?)\b[^.]{0,40}\b\d+\s?(mg|ml|mcg)\b|\btake (a |an )?(paracetamol|ibuprofen|aspirin|antibiotic|crocin|dolo|azithromycin|amoxicillin)\b)/i;

export function scrubDiagnostic(text: string): { text: string; scrubbed: boolean } {
  if (!text) return { text: '', scrubbed: false };
  let scrubbed = false;
  const parts = text.split(/(?<=[.!?।])\s+/).map(s => {
    if (LEAK_RE.test(s)) {
      scrubbed = true;
      return '[removed by non-diagnostic guardrail]';
    }
    return s;
  });
  return { text: parts.join(' '), scrubbed };
}
