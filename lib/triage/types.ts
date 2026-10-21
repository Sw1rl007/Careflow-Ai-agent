// Shared CareFlow types (used by API routes and the UI).

export type SourceType = 'text' | 'voice' | 'report' | 'image' | 'followup';

export interface Source {
  id: string; // e.g. S1, V1, R1
  type: SourceType;
  label: string;
  text: string;
  confidence?: number; // 0..1 — transcription / OCR confidence when known
  language?: string;
}

export interface RedFlag {
  label: string;
  origin: 'rule' | 'ai';
  esi_floor?: number; // rules only: the most urgent ESI this flag forces
  source_id?: string;
  excerpt?: string;
}

export interface Conflict {
  flag: string;
  detail?: string;
  kind: 'conflict' | 'low_confidence' | 'injection' | 'guardrail' | 'escalation';
  source_ids?: string[];
}

export interface TimelineEvent {
  when: string;
  event: string;
  source_id?: string;
}

export interface Pathway {
  name: string;
  relevance: number; // model-estimated, uncalibrated
}

export interface AuditEvent {
  at: string;
  actor: string; // 'ai:<model>' | 'rules' | 'patient' | 'triage_nurse' | 'physician' | 'system'
  action: string;
  detail?: string;
}

export interface Review {
  final_note: string;
  final_esi: number;
  decision: 'approved' | 'overridden';
  override_reason?: string;
  reviewer_role: string;
  reviewed_at: string;
}

export interface AiMeta {
  router: string; // why this model path was chosen
  models: string[];
  latency_ms: { guard?: number; vision?: number; llm?: number; total: number };
  prompt_guard_score?: number;
  fallback_used: boolean;
  rules_version: string;
  pii_masked?: Record<string, number>; // identifiers masked before any model call
}

// Stored inside the existing `extracted_summary` jsonb column so no schema migration is required.
export interface ExtractedSummary {
  chief_complaint: string;
  translation_en?: string;
  translation_confidence?: 'high' | 'medium' | 'low';
  timeline: TimelineEvent[];
  recommended_action: string; // routing action, never treatment advice
  clinical_pathways: Pathway[];
  red_flags: RedFlag[];
  esi_ai: number | null;
  esi_rules: number | null;
  esi_rationale: string;
  uncertainty: { level: 'low' | 'medium' | 'high'; reasons: string[] };
  draft_note: string;
  follow_up_questions_en: string[];
  sources: Source[];
  ai_meta: AiMeta;
  consent: { granted: true; version: string; at: string };
  withdraw_token_hash?: string;
  review?: Review;
  audit: AuditEvent[];
}

export interface TriageCase {
  id: string;
  patient_name: string;
  age: number | null;
  gender: string;
  language: string;
  symptoms_raw: string;
  extracted_summary: ExtractedSummary;
  esi_level: number;
  urgency_status: string;
  conflicts: Conflict[];
  missing_info: string[];
  follow_up_questions: string[];
  clinician_notes: string | null;
  status: 'pending_review' | 'approved' | 'overridden';
  created_at: string;
}

export const ESI_LABELS: Record<number, string> = {
  1: 'Resuscitation',
  2: 'Emergent',
  3: 'Urgent',
  4: 'Less Urgent',
  5: 'Non-Urgent',
};

export const LANGUAGES = [
  { value: 'Hinglish', label: 'Hinglish', whisper: 'hi' },
  { value: 'Hindi', label: 'Hindi · हिंदी', whisper: 'hi' },
  { value: 'English', label: 'English', whisper: 'en' },
  { value: 'Marathi', label: 'Marathi · मराठी', whisper: 'mr' },
  { value: 'Gujarati', label: 'Gujarati · ગુજરાતી', whisper: 'gu' },
  { value: 'Bengali', label: 'Bengali · বাংলা', whisper: 'bn' },
  { value: 'Tamil', label: 'Tamil · தமிழ்', whisper: 'ta' },
  { value: 'Telugu', label: 'Telugu · తెలుగు', whisper: 'te' },
] as const;

export const CONSENT_VERSION = 'dpdp-2023-v1';
