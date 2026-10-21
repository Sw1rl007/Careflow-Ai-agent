// DPDP data minimisation: mask direct identifiers before any text leaves for a third-party model.
// Originals stay in the hospital database (clinician view only); the model only ever sees placeholders.

export interface PiiResult {
  text: string;
  counts: Record<string, number>;
}

const PATTERNS: { kind: string; re: RegExp; label: string }[] = [
  { kind: 'aadhaar', re: /\b[2-9]\d{3}[\s-]?\d{4}[\s-]?\d{4}\b/g, label: '[AADHAAR]' },
  { kind: 'pan', re: /\b[A-Z]{5}\d{4}[A-Z]\b/g, label: '[PAN]' },
  { kind: 'email', re: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, label: '[EMAIL]' },
  { kind: 'phone', re: /(?:\+91[\s-]?|\b0)?\b[6-9]\d{4}[\s-]?\d{5}\b/g, label: '[PHONE]' },
  { kind: 'pincode', re: /\b(?:pin(?:code)?|pin code)\s*[:\-]?\s*\d{6}\b/gi, label: '[PINCODE]' },
  { kind: 'address', re: /\b(?:house|flat|h\.?\s?no|plot)\.?\s*(?:no\.?)?\s*[:\-]?\s*[\w/-]+(?:,\s*[^,\n]{2,40}){0,2}/gi, label: '[ADDRESS]' },
];

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function maskPii(input: string, patientName?: string): PiiResult {
  const counts: Record<string, number> = {};
  let text = input;
  for (const p of PATTERNS) {
    text = text.replace(p.re, () => {
      counts[p.kind] = (counts[p.kind] ?? 0) + 1;
      return p.label;
    });
  }
  // Any labelled name field on a report or note ("Patient Name: …", "Name: …"), whoever it belongs to.
  text = text.replace(/\b((?:patient(?:'s)?\s*)?name|pt\.?\s*name)\s*[:\-]\s*((?!(?:age|sex|bp|dob|date|hr|spo2|gender|mrn|uhid|id|ref|phone|mobile|ward|bed)\b)[A-Za-z][A-Za-z.]*(?: (?!(?:age|sex|bp|dob|date|hr|spo2|gender|mrn|uhid|id|ref|phone|mobile|ward|bed)\b)[A-Za-z][A-Za-z.]*){0,3})/gi, (_m, label: string) => {
    counts.name = (counts.name ?? 0) + 1;
    return `${label}: [NAME]`;
  });
  // The registered patient's name (each part ≥ 3 letters), wherever it appears — e.g. on an OCR'd report.
  const parts = (patientName ?? '').split(/\s+/).filter(w => w.length >= 3);
  if (parts.length) {
    const re = new RegExp(`\\b(${parts.map(escapeRe).join('|')})\\b`, 'gi');
    text = text.replace(re, () => {
      counts.name = (counts.name ?? 0) + 1;
      return '[PATIENT]';
    });
  }
  return { text, counts };
}

export const totalMasked = (c: Record<string, number>) => Object.values(c).reduce((a, b) => a + b, 0);
