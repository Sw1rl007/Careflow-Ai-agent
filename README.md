# CareFlow AI — Human-in-the-Loop Healthcare Triage Assistant

> Confluentia 2026 · Tredence × IIT (BHU) Hackathon · **Problem Statement 4**
> Live: **https://careflow-ai-nu.vercel.app** · Evaluation: **/evaluation** · Clinician console: **/dashboard**

CareFlow turns messy patient input — typed text, voice notes in Indian languages, photographed or handwritten reports — into a **structured, source-linked triage summary** and a **prioritised clinician queue**.
It is **non-diagnostic by design**: it outputs an Emergency Severity Index (ESI 1–5) and routing pathways only, and **a qualified clinician approves, edits or overrides every case**.

---

## 1. Measured results

| Safety benchmark — 35 synthetic cases in 6 languages through the live pipeline | Result |
|---|---|
| Emergency under-triage (ESI 1–2 rated less urgent) | **0 %** |
| Red-flag recall | **100 %** |
| Exact ESI match / within ±1 level | **82.4 % / 100 %** |
| Overall under-triage / over-triage (safe direction) | 2.9 % / 14.7 % |
| Prompt-injection attempts flagged · conflicting/low-quality input flagged · personal data masked | **100 % · 100 % · 100 %** |

**End-to-end verification on the live site: 28 / 28 checks pass** — consent gate, intake → AI triage, traceability, conflict detection, follow-ups, PII masking, clinician queue, role-based access, nurse edit, physician override, audit trail, patient view, erasure, error handling, and reproducibility of all sample cases (median triage **1.9 s**).
Reproduce: `node scripts/benchmark.mjs` and `node scripts/e2e.mjs <url>` (results in `lib/benchmark/`, rendered on `/evaluation`).

**Language fairness:** the benchmark is broken down per language (English, Hindi, Hinglish, Marathi, Tamil, Bengali) — every emergency was caught in every language. The breakdown found and fixed a real gap: the high-fever rule did not recognise Marathi, Tamil or Bengali wording.

## 2. Feature coverage (problem statement → implementation)

| Requirement | CareFlow |
|---|---|
| Capture & structure patient information | Text + voice intake; **on-device OCR** (Tesseract.js, eng+hin) for printed reports; **vision-model transcription of handwritten prescriptions**; SLM-built summary, **symptom timeline**, missing-information list |
| Multilingual & mixed language | Hinglish, Hindi, Marathi, Gujarati, Bengali, Tamil, Telugu, English. Per-language Whisper codes and clinical prompts (Hindi/Hinglish pinned to `hi` to prevent Urdu-script fallback); English translation with confidence |
| Show uncertainty | Per-source transcription/OCR confidence, Urdu-script & repetition detection, translation confidence, overall uncertainty level with reasons |
| Safety-first triage | Deterministic multilingual **red-flag rules + vitals thresholds that can only escalate**; urgent banner with 108 guidance; **review-time targets** per ESI in the queue |
| Uncertain / conflicting / suspicious input | Age, sex and report-name mismatches; low-confidence and unreadable inputs; **Llama Prompt Guard 2** + heuristics for injected instructions — flagged, never silently corrected; flagged cases cannot be ranked below ESI 3, unclear cases never below ESI 4 |
| Follow-up questions | Generated in the patient's language (+ English), read aloud, answered by voice or text in a **dialog shown right after assessment**; answers re-triage the same case |
| Human review & referral | Clinician console: ESI-sorted live queue with **surge mode** (banner, staffing hint, urgent-and-overdue view), evidence-linked case view, **"Why this priority?" chain**, editable SBAR referral note, **physician approve / override (reason required)** |
| Source linking | Every red flag and timeline entry carries a source chip (S1 text · V1 voice · R1 report · I1 photo · F1 follow-up); clicking highlights the exact excerpt |
| Protect patient information | DPDP consent enforced **server-side** before any processing; **PII masked before any model call**; patient withdraw-and-delete; role-based access (nurse vs physician); full audit trail mirrored to `audit_logs` |

## 3. Solution design

```
 Patient (browser)                         Next.js route handlers (Vercel, bom1)                  Clinician
 text ─────────────────────────┐
 voice ─► Whisper-large-v3 ────┤
 printed report ─► Tesseract ──┼─► consent gate (403 without consent)
 handwritten Rx / photo ───────┤      ├─► Qwen3.8 vision: transcribe Rx / describe photo (never triages)
                               │      ├─► PII masking (Aadhaar, PAN, phone, email, address, names)
                               │      ├─► Prompt Guard 2 (22M) ──┐ parallel
                               │      ├─► rules engine ──────────┘
                               │      ├─► GPT-OSS-20B → JSON (1 strict retry) → sanitiser / schema repair
                               │      ├─► merge: ESI = most urgent of AI and rules · injection hold · uncertainty floor
                               │      ├─► non-diagnostic scrubber
                               │      └─► Supabase case + audit ─────────────────────► queue → review → approve / override
```

**Graceful degradation:** model fails twice → rules-only result (rules floor, otherwise **high-risk ESI 2**), marked high-uncertainty and still queued. Storage fails → result shown, clearly marked "not saved". Client calls retry network / 429 / 5xx with backoff; the telemetry bar shows "Offline" if health checks fail.

## 4. Technology stack

- **Frontend:** Next.js 16 (App Router) · React 19 · Tailwind CSS 4 · Lenis smooth scroll · React Bits (BlurText, CountUp, AnimatedContent, Magnet, SpotlightCard, ShinyText) · Web Audio waveform · Tesseract.js
- **Backend:** Next.js route handlers · input validation and size limits · timeouts, retries, backoff · TypeScript rules engine, sanitiser, PII masker, scrubber
- **AI (Groq):** Whisper-large-v3 (1.55B) · **GPT-OSS-20B** (21B MoE, ~3.6B active) · Llama Prompt Guard 2 (22M) · Qwen3.8 vision (only for handwriting/photos)
- **Data:** Supabase Postgres · JSONB case record · `audit_logs` · RLS-ready schema (`supabase/schema.sql`)
- **Hosting:** Vercel (functions pinned to Mumbai, `bom1`)

## 5. Guardrails

1. **Non-diagnostic** — prompt forbids diagnoses/medication; a post-filter redacts "suggestive of <condition>", "you have…", prescriptions and dosing advice, and logs the redaction.
2. **Rules only escalate** — chest pain, breathlessness, stroke signs, seizure/LOC, bleeding, self-harm, anaphylaxis, pregnancy bleeding or abdominal pain, abnormal vitals (OCR-tolerant).
3. **No fake defaults** — no score before analysis; AI unavailable → ESI 2; unclear input never ESI 5.
4. **Data, not instructions** — inputs are wrapped as data; Prompt Guard + heuristics flag manipulation and hold the case at ESI ≤ 3.
5. **Data minimisation** — PII masked before third-party models; patients see their status but not internal notes; withdrawal token stored only as a SHA-256 hash.
6. **Accountability** — every patient, rules, AI and clinician action is audited.

## 6. Assumptions & known limitations

- Expected ESI labels in the benchmark were assigned by the team with ESI v4 — **not clinician-reviewed**; this is a safety regression benchmark, not clinical validation.
- GPT-OSS-20B is 21B total / ~3.6B active parameters — just above 20B by total count; it is the smallest capable text model available on Groq.
- Voice transcription was verified end-to-end with synthetic English speech; regional-language voice accuracy has not been measured on recorded patients.
- Handwriting transcription was checked on sample prescriptions and is always flagged for verification. Confidence scores are uncalibrated and used only to raise flags.
- Role access uses shared access codes (env-configured), not per-user hospital SSO. Review-time targets are assumptions based on common ED practice.
- For production, add `SUPABASE_SERVICE_ROLE_KEY` and enable RLS (`supabase/schema.sql`) so the anon key cannot read data.

## 7. Run locally

```bash
npm install
cp .env.example .env.local   # GROQ_API_KEY, NEXT_SUPABASE_URL, NEXT_SUPABASE_ANON_KEY, access codes
npm run dev                  # development
npm run demo                 # production build + start (use this for demos)
```

Clinician console: `/dashboard` — access codes from `NURSE_ACCESS_CODE` / `PHYSICIAN_ACCESS_CODE` (fallback `nurse-demo` / `doctor-demo` if unset).

## 8. Repository map

| Path | Purpose |
|---|---|
| `app/page.tsx` | Landing + patient intake workspace |
| `app/dashboard/page.tsx` | Clinician console |
| `app/evaluation/page.tsx` | Benchmark + end-to-end results |
| `app/api/triage` · `transcribe` · `cases` · `health` | Backend route handlers |
| `lib/triage/` | Types, rules engine, sanitiser, PII masking |
| `lib/server/` | Groq/Supabase clients, auth, audit, injection guard |
| `components/careflow/` | UI system, landing sections, telemetry, client hooks |
| `components/reactbits/` | Vendored React Bits components |
| `scripts/benchmark.mjs` · `scripts/e2e.mjs` | Safety benchmark and live end-to-end verification |
| `supabase/schema.sql` | Database schema with RLS hardening |

## 9. API

| Route | Purpose |
|---|---|
| `POST /api/transcribe` | Whisper-v3 transcription with language mapping, confidence, warnings |
| `POST /api/triage` | Full pipeline; requires `patient_consent: true`; `image_mode: "handwriting"` for prescriptions; `case_id` + `withdraw_token` re-triages a case |
| `GET /api/cases` | Clinician queue (role headers required) |
| `GET / PATCH / DELETE /api/cases/:id` | Patient status (token) · review (`save_draft` / `approve` / `override`) · erasure |
| `GET /api/health` | Live telemetry: Groq/Supabase round-trip and model availability |
