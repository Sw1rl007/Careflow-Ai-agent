# CareFlow AI — Human-in-the-Loop Healthcare Triage Assistant

> Confluentia 2026 · Tredence × IIT (BHU) Hackathon · Problem Statement 4

CareFlow turns messy patient input (typed text, voice notes in Indian languages, photographed reports) into a **structured, source-linked triage summary** and a **prioritised clinician queue**.
It is **non-diagnostic by design**: it outputs an Emergency Severity Index (ESI 1–5) and routing pathways only, and **a qualified clinician approves, edits or overrides every case**.

---

## What it does (mapped to the problem statement)

| Requirement | How CareFlow delivers it |
|---|---|
| Capture & structure patient information | Text + voice intake, **on-device OCR** of reports (Tesseract.js, eng+hin), SLM-built summary, **symptom timeline**, missing-information list |
| Multilingual & mixed-language | Hinglish, Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, English. Per-language Whisper codes + clinical prompts; Hindi/Hinglish pinned to `hi` to prevent Urdu-script fallback. English translation with confidence |
| Show uncertainty | Per-source transcription/OCR confidence, Urdu-script and repetition detection, translation confidence, overall uncertainty level with reasons |
| Safety-first triage | **Deterministic multilingual red-flag rules + vitals thresholds** (SpO₂, BP, HR, glucose) that can only *escalate* the AI's ESI; urgent banner with 108 guidance |
| Uncertain / conflicting / suspicious input | Age, sex and report-name mismatch detection, low-confidence flags, **Llama Prompt Guard 2** + heuristics for injected instructions — flagged, never silently corrected |
| Human review & referral | Clinician console: ESI-sorted live queue, evidence-linked case view, editable SBAR referral note, **approve / override (reason required)** |
| Source linking | Every red flag and timeline entry carries a source chip (S1 text, V1 voice, R1 report, I1 photo, F1 follow-up); clicking highlights the exact excerpt |
| Protect patient information | Explicit DPDP consent enforced **server-side** before any processing or storage, patient **withdraw-and-delete**, role-based access (nurse vs physician), full audit trail |

## Pipeline

```
 Patient (browser)                               Server (Next.js route handlers)                     Clinician
 ───────────────────                             ─────────────────────────────────                   ──────────
 text ─────────────┐
 voice ─► Whisper-v3 (per-language, confidence) ─┤
 report ─► Tesseract OCR (on-device) ────────────┼─► consent gate (403 without consent)
 photo w/o text ───────────────────────────────┐ │   │
                                               │ │   ├─► Qwen3.8 vision: describe photo only (no triage)
                                               └─┼───┤
                                                 │   ├─► Prompt Guard 2 (22M) ─┐   in parallel
                                                 │   ├─► Rules engine ─────────┤
                                                 │   ├─► GPT-OSS-20B SLM (JSON, 1 retry) ──► sanitiser (schema repair)
                                                 │   ├─► merge: ESI = min(AI, rules floor); unknown → 3
                                                 │   ├─► non-diagnostic scrubber
                                                 │   └─► Supabase insert + audit ──────────────────────► queue → review → approve/override
```

**Model choices (SLM-first):** all triage reasoning runs on **GPT-OSS-20B** (21B total / ~3.6B active MoE). Injection detection uses a **22M** classifier. OCR is local in the browser (no model call). The only larger model, Qwen3.8-27B vision, is called *only* for photos without readable text, *only* to describe what is visible; the SLM still does the triage. Measured end-to-end latency is ~1–3 s per case.

**Graceful degradation:** if the LLM fails twice or returns unusable JSON, CareFlow returns a **rules-only** result (ESI floor or a conservative ESI 3), marks it high-uncertainty, and still queues it. If storage fails, the triage is still shown with a clear "not saved" warning. Client calls retry transient errors (network, 429, 5xx) with backoff.

## Guardrails

1. **Non-diagnostic** — system prompt forbids diagnoses and medication; a post-filter redacts "suggestive of <disease>", "you have…", prescriptions and dosing advice, and logs the redaction.
2. **Rules only escalate** — deterministic floors for chest pain, breathing difficulty, stroke signs, seizure/LOC, severe bleeding, self-harm, anaphylaxis, pregnancy bleeding, abnormal vitals (OCR-tolerant, e.g. `5002` → SpO₂).
3. **No fake defaults** — the UI never shows a score before analysis.
4. **Data-not-instructions** — patient text is wrapped as `<source>` data; Prompt Guard + heuristics flag manipulation attempts, and a flagged case cannot be ranked below ESI 3 until reviewed.
5. **Consent & erasure** — consent enforced by the API, not just the checkbox; the patient's withdrawal token is stored only as a SHA-256 hash.
6. **Accountability** — every AI, rules, patient and clinician action is written to the case's audit trail and mirrored to `audit_logs`.

## Assumptions

- Users are an Indian OPD/ED front-door: patients self-report (or are helped by staff); triage nurses and physicians review.
- ESI v4 is the urgency scale; the AI's level is *provisional* until a physician finalises it.
- Reports are photos/scans of printed text; handwriting is out of scope for on-device OCR.
- Clinician access codes stand in for hospital SSO in this prototype.

## Known limitations

- Not clinically validated; ESI accuracy has not been measured against a labelled dataset. Rule keywords cover common phrasings only.
- Confidence scores (Whisper log-prob, Tesseract) are uncalibrated and used for flagging only.
- Role-based access uses shared demo access codes, not per-user identity; the withdrawal token lives in the patient's browser storage.
- The vision model exceeds 20B parameters (used narrowly, see above). Translations come from the SLM and can be imperfect for low-resource languages.
- For production: set `SUPABASE_SERVICE_ROLE_KEY` and enable RLS (`supabase/schema.sql`) so the public anon key cannot read data.

## Run locally

```bash
npm install
cp .env.example .env.local   # fill in GROQ_API_KEY and Supabase keys
npm run dev                  # http://localhost:3000
```

Clinician console: `/dashboard` — demo codes **nurse-demo** (triage nurse) and **doctor-demo** (physician), overridable via env.

## 3-minute demo script

1. **Intake → "Chest pain · Hinglish"**, click **Use sample report** (watch on-device OCR), tick consent, **Send to care team**. Show the pipeline tracker, ESI 2 urgent banner, rule flags linked to S1/R1, and Hinglish follow-up questions.
2. Answer a follow-up by voice → **Update assessment** (same case is re-triaged).
3. **"Injection attempt"** preset → Prompt Guard flags it; the attacker-requested ESI 5 is **held at ESI 3** until a clinician reviews.
4. **Clinician console** (doctor-demo) → case at the top of the queue → click a red flag to jump to the highlighted source → edit the SBAR note → set ESI 1 with a reason → **Override & finalise** → audit trail.
5. Back on intake → **Check review status**, then **Withdraw consent & delete**.

## API

| Route | Purpose |
|---|---|
| `POST /api/transcribe` | Whisper-v3 transcription with language mapping, confidence, warnings |
| `POST /api/triage` | Full pipeline; requires `patient_consent: true`; `case_id` + `withdraw_token` re-triages an existing case |
| `GET /api/cases` | Clinician queue (role headers required) |
| `GET/PATCH/DELETE /api/cases/:id` | Patient status (token) · clinician review (`save_draft` / `approve` / `override`) · erasure |
| `GET /api/health` | Live telemetry: Groq/Supabase round-trip and model availability |

Tech: Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Supabase · Groq (Whisper-large-v3, GPT-OSS-20B, Llama Prompt Guard 2 22M, Qwen3.8 vision) · Tesseract.js.
