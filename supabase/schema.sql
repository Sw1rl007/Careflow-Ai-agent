-- CareFlow AI — Supabase schema (idempotent). Run in the Supabase SQL editor.
-- The app stores all structured AI output inside `extracted_summary` (jsonb), so the
-- table shape stays stable as the pipeline evolves.

create table if not exists public.triage_cases (
  id uuid primary key default gen_random_uuid(),
  patient_name text,
  age int,
  gender text,
  language text,
  symptoms_raw text,
  extracted_summary jsonb,          -- summary, sources, red flags, timeline, review, audit trail, consent record
  esi_level int check (esi_level between 1 and 5),
  urgency_status text,
  conflicts jsonb default '[]'::jsonb,
  missing_info jsonb default '[]'::jsonb,
  follow_up_questions jsonb default '[]'::jsonb,
  clinician_notes text,
  status text default 'pending_review' check (status in ('pending_review', 'approved', 'overridden')),
  created_at timestamptz default now()
);

create index if not exists triage_cases_queue_idx on public.triage_cases (status, esi_level, created_at);

-- Append-only mirror of AI + human actions. Deletion events keep case_id null so the
-- record of an erasure survives the erasure itself (no personal data is stored here).
create table if not exists public.audit_logs (
  id bigserial primary key,
  case_id uuid references public.triage_cases (id) on delete set null,
  action text not null,
  details text,
  performed_by text,                -- 'patient' | 'rules' | 'ai:<model>' | 'triage_nurse' | 'physician'
  role text,
  "timestamp" timestamptz default now()
);

-- ── Production hardening ───────────────────────────────────────────────
-- All database access goes through the Next.js API routes. Set SUPABASE_SERVICE_ROLE_KEY
-- on the server, then enable RLS with NO anon policies so the public anon key cannot
-- read or write patient data directly.
alter table public.triage_cases enable row level security;
alter table public.audit_logs enable row level security;
-- (Intentionally no policies for the `anon` role.)
--
-- Demo fallback ONLY (if you cannot use the service-role key yet):
--   create policy "demo anon all" on public.triage_cases for all to anon using (true) with check (true);
--   create policy "demo anon insert audit" on public.audit_logs for insert to anon with check (true);
