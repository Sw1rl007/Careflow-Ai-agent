'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppNav, PriorityChain, Badge, Bar, ConfidenceBadge, EsiMeter, EsiPill, Icon, ICONS, Panel, Skeleton, SourceChip, cx, esiTone } from '@/components/careflow/ui';
import { TelemetryBar } from '@/components/careflow/telemetry';
import ShinyText from '@/components/reactbits/ShinyText';
import { ApiError, fetchJson, timeAgo, useStored } from '@/components/careflow/client';
import { ESI_LABELS, type Conflict, type ExtractedSummary, type Source, type TriageCase } from '@/lib/triage/types';

type Role = 'triage_nurse' | 'physician';
type Auth = { role: Role; code: string };
const AUTH_KEY = 'careflow.clinician';
const ROLE_LABEL: Record<Role, string> = { triage_nurse: 'Triage nurse', physician: 'Physician' };

// Target time-to-clinician by ESI level (assumption based on common ED practice; configurable per hospital).
const TARGET_MIN: Record<number, number> = { 1: 0, 2: 10, 3: 30, 4: 60, 5: 120 };
function reviewTarget(c: TriageCase, now: number) {
  if (c.status !== 'pending_review') return null;
  const target = TARGET_MIN[c.esi_level] ?? 60;
  const left = Math.round(target - (now - +new Date(c.created_at)) / 60000);
  const fmt = (m: number) => (m >= 2880 ? `${Math.round(m / 1440)}d` : m >= 120 ? `${Math.round(m / 60)}h` : `${m}m`);
  if (target === 0) return { overdue: true, label: 'see now', tone: 'rose' as const };
  if (left < 0) return { overdue: true, label: `overdue ${fmt(-left)}`, tone: 'rose' as const };
  return { overdue: false, label: `due in ${fmt(left)}`, tone: left <= target * 0.25 ? ('amber' as const) : ('zinc' as const) };
}

// Older rows (created before the structured pipeline) lack most fields — normalise so the UI never crashes.
function normalise(c: TriageCase): TriageCase {
  const s = (c.extracted_summary ?? {}) as Partial<ExtractedSummary>;
  const sources: Source[] = s.sources?.length ? s.sources : [{ id: 'S1', type: 'text', label: 'Patient message', text: c.symptoms_raw ?? '' }];
  return {
    ...c,
    conflicts: Array.isArray(c.conflicts) ? c.conflicts.map(x => ({ ...x, kind: x.kind ?? 'conflict' }) as Conflict) : [],
    missing_info: Array.isArray(c.missing_info) ? c.missing_info : [],
    follow_up_questions: Array.isArray(c.follow_up_questions) ? c.follow_up_questions : [],
    extracted_summary: {
      chief_complaint: s.chief_complaint ?? '—',
      timeline: Array.isArray(s.timeline) ? s.timeline : typeof s.timeline === 'string' ? [{ when: s.timeline, event: 'Onset (unstructured)', source_id: 'S1' }] : [],
      recommended_action: s.recommended_action ?? '',
      clinical_pathways: (s.clinical_pathways ?? []).map(p => ({ name: p.name, relevance: p.relevance ?? (p as { confidence?: number }).confidence ?? 0 })),
      red_flags: s.red_flags ?? [],
      esi_ai: s.esi_ai ?? c.esi_level ?? null,
      esi_rules: s.esi_rules ?? null,
      esi_rationale: s.esi_rationale ?? '',
      uncertainty: s.uncertainty ?? { level: 'high', reasons: ['Legacy record — created before uncertainty tracking'] },
      draft_note: s.draft_note ?? '',
      follow_up_questions_en: s.follow_up_questions_en ?? [],
      sources,
      ai_meta: s.ai_meta as ExtractedSummary['ai_meta'],
      consent: s.consent as ExtractedSummary['consent'],
      review: s.review,
      audit: s.audit ?? [],
      translation_en: s.translation_en,
      translation_confidence: s.translation_confidence,
    },
  };
}

export default function Dashboard() {
  const [auth, setAuth, ready] = useStored<Auth>(AUTH_KEY, 'session');
  const signOut = useCallback(() => setAuth(null), [setAuth]);

  return (
    <div className="min-h-screen">
      <AppNav />
      <TelemetryBar />
      {!ready ? null : auth ? <Console auth={auth} onSignOut={signOut} /> : <SignIn onAuth={a => setAuth(a)} />}
    </div>
  );
}

function SignIn({ onAuth }: { onAuth: (a: Auth) => void }) {
  const [role, setRole] = useState<Role>('physician');
  const [code, setCode] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      await fetchJson('/api/cases?status=pending_review', { headers: { 'x-careflow-role': role, 'x-careflow-code': code } }, { retries: 0 });
      onAuth({ role, code });
    } catch (e2) {
      setErr(e2 instanceof ApiError && e2.status === 401 ? 'Invalid access code for this role.' : e2 instanceof Error ? e2.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pt-20">
      <Panel title="Clinician sign-in" icon={<Icon d={ICONS.shield} />}>
        <form onSubmit={go} className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            {(['triage_nurse', 'physician'] as Role[]).map(r => (
              <button type="button" key={r} onClick={() => setRole(r)} className={cx('rounded-xl border p-3 text-left transition', role === r ? 'border-brand/50 bg-mint/60' : 'border-line hover:border-slate-300')}>
                <p className="text-sm font-medium text-ink">{ROLE_LABEL[r]}</p>
                <p className="mt-0.5 text-[12px] text-slate-500">{r === 'physician' ? 'Approve, override, finalise, delete' : 'View queue, edit draft notes'}</p>
              </button>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-slate-500">Access code</span>
            <input type="password" required value={code} onChange={e => setCode(e.target.value)} className="cf-input" placeholder="••••••••" autoFocus />
          </label>
          {err && <p className="text-xs text-rose-600">{err}</p>}
          <button disabled={busy} className="w-full rounded-xl bg-brand py-2.5 text-sm font-semibold text-white hover:bg-brand-hover disabled:opacity-50">
            {busy ? 'Verifying…' : 'Open review queue'}
          </button>
          <p className="text-center text-[12px] text-slate-400">Demo codes are listed in the README. Access is role-restricted and every action is audit-logged.</p>
        </form>
      </Panel>
    </main>
  );
}

function Console({ auth, onSignOut }: { auth: Auth; onSignOut: () => void }) {
  const [cases, setCases] = useState<TriageCase[] | null>(null);
  const [filter, setFilter] = useState<'pending_review' | 'reviewed' | 'all'>('pending_review');
  const [query, setQuery] = useState('');
  const [pickedId, setSelectedId] = useState<string | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [err, setErr] = useState<string | null>(null);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [surgeView, setSurgeView] = useState(false);
  const headers = useMemo(() => ({ 'x-careflow-role': auth.role, 'x-careflow-code': auth.code }), [auth]);

  const load = useCallback(async () => {
    try {
      const r = await fetchJson<{ cases: TriageCase[] }>('/api/cases?status=all', { headers }, { retries: 2, timeoutMs: 20_000 });
      setCases(r.cases.map(normalise));
      setErr(null);
      setLastSync(new Date());
      setNow(Date.now());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return onSignOut();
      setErr(e instanceof Error ? `${e.message} Showing last known queue.` : 'Could not refresh.');
    }
  }, [headers, onSignOut]);

  useEffect(() => {
    const first = setTimeout(load, 0);
    const id = setInterval(load, 15_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [load]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (cases ?? [])
      .filter(c => (filter === 'all' ? true : filter === 'pending_review' ? c.status === 'pending_review' : c.status !== 'pending_review'))
      .filter(c => !q || `${c.patient_name} ${c.extracted_summary.chief_complaint} ${c.language}`.toLowerCase().includes(q))
      // Surge view: only what needs a clinician now — ESI 1–2 and anything past its review target.
      .filter(c => !surgeView || (c.status === 'pending_review' && (c.esi_level <= 2 || reviewTarget(c, now)?.overdue)))
      .sort((a, b) => a.esi_level - b.esi_level || +new Date(a.created_at) - +new Date(b.created_at));
  }, [cases, filter, query, surgeView, now]);

  // Selection falls back to the most urgent visible case.
  const selectedId = visible.some(c => c.id === pickedId) ? pickedId : (visible[0]?.id ?? null);

  // Linear-style keyboard navigation: j / k or arrow keys move through the queue.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input, textarea, select')) return;
      const i = visible.findIndex(c => c.id === selectedId);
      if (e.key === 'j' || e.key === 'ArrowDown') setSelectedId(visible[Math.min(visible.length - 1, i + 1)]?.id ?? null);
      if (e.key === 'k' || e.key === 'ArrowUp') setSelectedId(visible[Math.max(0, i - 1)]?.id ?? null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, selectedId]);

  const pending = (cases ?? []).filter(c => c.status === 'pending_review');
  const overdue = pending.filter(c => reviewTarget(c, now)?.overdue).length;
  const urgentPending = pending.filter(c => c.esi_level <= 2).length;
  // Surge: the queue is outrunning the team (assumption: ≥5 cases past target, or half the queue).
  const surge = overdue >= 5 || (pending.length >= 4 && overdue / pending.length >= 0.5);
  // Assumption for the staffing hint: one clinician clears ~4 triage reviews per 30 minutes.
  const extraStaff = Math.max(1, Math.ceil(overdue / 4));
  const urgent = pending.filter(c => c.esi_level <= 2).length;
  const waits = pending.map(c => (now - +new Date(c.created_at)) / 60000).sort((a, b) => a - b);
  const medianWait = waits.length ? waits[Math.floor(waits.length / 2)] : 0;
  const selected = (cases ?? []).find(c => c.id === selectedId) ?? null;

  const onUpdated = (c: TriageCase | null, removedId?: string) => {
    setCases(cs => (cs ?? []).flatMap(x => (x.id === removedId ? [] : c && x.id === c.id ? [normalise(c)] : [x])));
    const name = c?.patient_name ?? (cases ?? []).find(x => x.id === removedId)?.patient_name ?? 'Case';
    if (removedId) setToast(`${name}'s record was deleted.`);
    else if (c && c.status !== 'pending_review') setToast(`${name} finalised as ESI ${c.esi_level} (${c.status}) — moved to Reviewed.`);
    setTimeout(() => setToast(null), 4000);
  };

  return (
    <main className="mx-auto max-w-[1400px] px-4 pb-14 pt-10 sm:px-8">
      <div className="mb-8">
        <ShinyText text="Clinician console" color="#0b4f4a" shineColor="#7fd6c0" speed={3} className="text-[14px] font-semibold" />
        <h1 className="cf-display mt-2 text-[clamp(2.2rem,4.5vw,3.6rem)] font-bold text-ink">
          Review queue — <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">most urgent first.</span>
        </h1>
      </div>
      <div className="mb-5 grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Awaiting review" value={pending.length} />
        <Stat label="ESI 1–2 waiting" value={urgent} tone={urgent ? 'rose' : undefined} />
        <Stat label="Median wait" value={medianWait < 120 ? Math.round(medianWait) : medianWait < 2880 ? Math.round(medianWait / 60) : Math.round(medianWait / 1440)} suffix={medianWait < 120 ? 'min' : medianWait < 2880 ? 'h' : 'days'} />
        <Stat label="Past review target" value={overdue} tone={overdue ? 'rose' : undefined} />
        <div className="cf-panel col-span-2 flex items-center justify-between gap-3 rounded-2xl px-4 py-3 md:col-span-1">
          <div>
            <p className="text-[12px] text-slate-500">Signed in as</p>
            <p className="text-sm font-medium text-ink">{ROLE_LABEL[auth.role]}</p>
          </div>
          <button onClick={onSignOut} className="rounded-lg px-2 py-1 text-[12px] text-slate-500 hover:bg-slate-100 hover:text-ink">
            Sign out
          </button>
        </div>
      </div>

      {surge && (
        <div role="alert" className="cf-rise mb-5 flex flex-col gap-3 rounded-[24px] border border-rose-200 bg-rose-50 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <span className="cf-ring-urgent mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-rose-500 text-white">
              <Icon d={ICONS.alert} className="size-4" />
            </span>
            <div>
              <p className="text-[15px] font-semibold text-rose-900">Surge — the queue is outrunning the team</p>
              <p className="text-[13px] text-rose-800">
                {overdue} case{overdue === 1 ? '' : 's'} past review target · {urgentPending} at ESI 1–2 waiting · suggest calling in <b>{extraStaff} more clinician{extraStaff === 1 ? '' : 's'}</b> and reviewing ESI 1–2 first.
              </p>
            </div>
          </div>
          <button onClick={() => setSurgeView(v => !v)} className={cx('shrink-0 rounded-full px-4 py-2 text-[13px] font-semibold transition', surgeView ? 'bg-white text-rose-700 ring-1 ring-rose-300' : 'bg-rose-600 text-white hover:bg-rose-700')}>
            {surgeView ? 'Show full queue' : 'Surge view: urgent & overdue only'}
          </button>
        </div>
      )}
      {toast && (
        <div role="status" className="cf-rise fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-xl border border-brand/30 bg-[#0b1714]/95 px-4 py-2.5 text-sm text-brand shadow-2xl backdrop-blur">
          {toast}
        </div>
      )}
      {err && <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">{err}</p>}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[360px_minmax(0,1fr)]">
        {/* Queue */}
        <section className="cf-panel flex max-h-[calc(100vh-200px)] min-h-[420px] flex-col rounded-2xl lg:sticky lg:top-24">
          <div className="space-y-2.5 border-b border-line p-3">
            <div className="flex gap-1 rounded-lg bg-mist p-1">
              {(
                [
                  ['pending_review', 'Pending'],
                  ['reviewed', 'Reviewed'],
                  ['all', 'All'],
                ] as const
              ).map(([k, l]) => (
                <button key={k} onClick={() => setFilter(k)} className={cx('flex-1 rounded-md py-1 text-xs font-medium transition', filter === k ? 'bg-white text-ink shadow-[0_1px_2px_rgba(14,26,36,0.08)]' : 'text-slate-500 hover:text-ink')}>
                  {l}
                </button>
              ))}
            </div>
            <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search patient or complaint…" className="cf-input py-1.5 text-xs" />
            <p className="flex justify-between text-[11px] text-slate-400">
              <span>Sorted by ESI, then wait time · j/k to navigate</span>
              <span>{lastSync ? `synced ${lastSync.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}</span>
            </p>
          </div>
          <ul data-lenis-prevent className="flex-1 overflow-y-auto p-1.5">
            {!cases &&
              [0, 1, 2, 3, 4].map(i => (
                <li key={i} className="p-2">
                  <Skeleton className="h-12 w-full" />
                </li>
              ))}
            {cases && visible.length === 0 && <li className="p-6 text-center text-sm text-slate-500">Queue is clear.</li>}
            {visible.map(c => {
              const flags = c.extracted_summary.red_flags.length;
              const conflicts = c.conflicts.length;
              return (
                <li key={c.id}>
                  <button onClick={() => setSelectedId(c.id)} className={cx('flex w-full items-start gap-3 rounded-xl p-2.5 text-left transition', selectedId === c.id ? 'bg-slate-100' : 'hover:bg-mist')}>
                    <EsiPill esi={c.esi_level} pulse={c.status === 'pending_review' && c.esi_level <= 2} />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="truncate text-sm font-medium text-ink">{c.patient_name || 'Unnamed'}</p>
                        <span className="flex shrink-0 items-center gap-1.5">
                          {(() => {
                            const t = reviewTarget(c, now);
                            return t && <Badge tone={t.tone} className={t.overdue ? 'font-semibold' : ''}>{t.label}</Badge>;
                          })()}
                          <span className="font-mono text-[11px] text-slate-500">{timeAgo(c.created_at)}</span>
                        </span>
                      </div>
                      <p className="truncate text-[12px] text-slate-500">{c.extracted_summary.chief_complaint}</p>
                      <div className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-500">
                        <span>
                          {c.age ?? '?'}
                          {c.gender ? c.gender[0] : ''} · {c.language}
                        </span>
                        {flags > 0 && <Badge tone="rose">{flags} flag{flags > 1 ? 's' : ''}</Badge>}
                        {conflicts > 0 && <Badge tone="amber">{conflicts} issue{conflicts > 1 ? 's' : ''}</Badge>}
                        {c.status !== 'pending_review' && <Badge tone="emerald">{c.status}</Badge>}
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Detail */}
        {selected ? <CaseDetail key={selected.id} c={selected} auth={auth} headers={headers} onUpdated={onUpdated} /> : <div className="cf-panel grid min-h-[420px] place-items-center rounded-2xl text-sm text-slate-500">{cases ? 'Select a case' : 'Loading queue…'}</div>}
      </div>
    </main>
  );
}

function Stat({ label, value, suffix, tone }: { label: string; value: number; suffix?: string; tone?: 'rose' }) {
  return (
    <div className="cf-panel rounded-2xl px-4 py-3">
      <p className="text-[12px] text-slate-500">{label}</p>
      <p className={cx('font-mono text-2xl font-semibold tabular-nums', tone === 'rose' ? 'text-rose-600' : 'text-ink')}>
        {value}
        {suffix && <span className="ml-1 text-xs font-normal text-slate-500">{suffix}</span>}
      </p>
    </div>
  );
}

function highlight(text: string, excerpt?: string) {
  const needle = excerpt?.replace(/^…|…$/g, '').trim();
  const at = needle ? text.indexOf(needle) : -1;
  if (!needle || at < 0) return text;
  return (
    <>
      {text.slice(0, at)}
      <mark className="rounded bg-amber-200 px-0.5 text-amber-950">{needle}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

function CaseDetail({ c, auth, headers, onUpdated }: { c: TriageCase; auth: Auth; headers: Record<string, string>; onUpdated: (c: TriageCase | null, removedId?: string) => void }) {
  const s = c.extracted_summary;
  const [focus, setFocus] = useState<{ id: string; excerpt?: string } | null>(null);
  const [note, setNote] = useState(c.clinician_notes || s.review?.final_note || s.draft_note || '');
  const [finalEsi, setFinalEsi] = useState(s.review?.final_esi ?? c.esi_level);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const isPhysician = auth.role === 'physician';
  const changedEsi = finalEsi !== c.esi_level;

  const select = (id: string, excerpt?: string) => {
    setFocus({ id, excerpt });
    document.getElementById(`src-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  async function act(action: 'save_draft' | 'approve' | 'override') {
    setBusy(action);
    setMsg(null);
    try {
      const r = await fetchJson<{ case: TriageCase }>(`/api/cases/${c.id}`, { method: 'PATCH', headers: { ...headers, 'Content-Type': 'application/json' }, body: JSON.stringify({ action, note, final_esi: finalEsi, override_reason: reason }) }, { retries: 1 });
      onUpdated(r.case);
      setMsg({ ok: true, text: action === 'save_draft' ? 'Draft saved.' : action === 'approve' ? 'Triage note approved and finalised.' : 'Override recorded and finalised.' });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Failed.' });
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    if (!window.confirm(`Permanently delete ${c.patient_name}'s record? This cannot be undone.`)) return;
    setBusy('delete');
    try {
      await fetchJson(`/api/cases/${c.id}`, { method: 'DELETE', headers }, { retries: 1 });
      onUpdated(null, c.id);
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : 'Delete failed.' });
      setBusy(null);
    }
  }

  return (
    <div className="min-w-0 space-y-4">
      {/* Header */}
      <section className="cf-panel cf-rise flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
        <div className="flex items-center gap-3">
          <EsiPill esi={c.esi_level} pulse={c.status === 'pending_review' && c.esi_level <= 2} />
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-ink">{c.patient_name || 'Unnamed patient'}</h1>
            <p className="text-xs text-slate-500">
              {c.age ?? 'Age ?'} · {c.gender || 'Sex ?'} · {c.language} · arrived {timeAgo(c.created_at)} ago · <span className="font-mono">{c.id.slice(0, 8)}</span>
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Badge tone={esiTone(c.esi_level)}>ESI {c.esi_level} · {ESI_LABELS[c.esi_level]}</Badge>
          <Badge tone={c.status === 'pending_review' ? 'amber' : 'emerald'}>{c.status.replace('_', ' ')}</Badge>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="space-y-4 xl:col-span-7">
          <Panel title="Structured summary" icon={<Icon d={ICONS.layers} />}>
            <p className="text-base font-medium text-ink">{s.chief_complaint}</p>
            {s.translation_en && (
              <div className="mt-3 rounded-lg border border-line bg-mist p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[12px] font-medium text-slate-500">English translation</span>
                  <Badge tone={s.translation_confidence === 'high' ? 'emerald' : s.translation_confidence === 'medium' ? 'amber' : 'rose'}>{s.translation_confidence ?? 'unknown'} confidence</Badge>
                </div>
                <p className="text-sm text-slate-700">{s.translation_en}</p>
              </div>
            )}
            {s.timeline.length > 0 && (
              <ol className="mt-4 space-y-0 border-l border-line pl-4">
                {s.timeline.map((t, i) => (
                  <li key={i} className="relative pb-3 last:pb-0">
                    <span className="absolute -left-[21px] top-1.5 size-2 rounded-full bg-brand ring-4 ring-white" />
                    <p className="text-[12px] font-medium text-brand">{t.when || 'Time not stated'}</p>
                    <p className="flex items-center gap-1.5 text-sm text-slate-700">
                      {t.event} <SourceChip id={t.source_id} sources={s.sources} onSelect={id => select(id)} active={focus?.id === t.source_id} />
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          <Panel title="Sources & evidence" icon={<Icon d={ICONS.file} />} right={<span className="text-[11px] text-slate-400">Click any chip to jump to its source</span>}>
            <div className="space-y-2">
              {s.sources.map(src => (
                <div id={`src-${src.id}`} key={src.id} className={cx('rounded-xl border p-3 transition', focus?.id === src.id ? 'border-amber-300 bg-amber-50' : 'border-line bg-mist')}>
                  <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
                    <SourceChip id={src.id} sources={s.sources} />
                    <span className="text-xs font-medium text-slate-700">{src.label}</span>
                    <Badge>{src.type}</Badge>
                    <ConfidenceBadge value={src.confidence} />
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-500">{focus?.id === src.id ? highlight(src.text, focus.excerpt) : src.text}</p>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="Suggested follow-up questions" icon={<Icon d={ICONS.chat} />}>
            {c.follow_up_questions.length === 0 ? (
              <p className="text-sm text-slate-500">None.</p>
            ) : (
              <ul className="space-y-2">
                {c.follow_up_questions.map((q, i) => (
                  <li key={i} className="rounded-lg bg-mist px-3 py-2">
                    <p className="text-sm text-ink">{q}</p>
                    {s.follow_up_questions_en[i] && s.follow_up_questions_en[i] !== q && <p className="text-[12px] text-slate-500">{s.follow_up_questions_en[i]}</p>}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>

        <div className="space-y-4 xl:col-span-5">
          <Panel title="Priority" icon={<Icon d={ICONS.pulse} />}>
            <EsiMeter esi={c.esi_level} />
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {[
                ['AI (SLM)', s.esi_ai],
                ['Rules floor', s.esi_rules],
                ['Current', c.esi_level],
              ].map(([l, v]) => (
                <div key={l as string} className="rounded-lg bg-mist py-2">
                  <p className="text-[11px] text-slate-500">{l}</p>
                  <p className="font-mono text-lg font-semibold text-ink">{v ?? '—'}</p>
                </div>
              ))}
            </div>
            <div className="mt-4 rounded-2xl bg-mist p-4">
              <p className="mb-2.5 text-[12px] font-semibold text-ink">Why this priority?</p>
              <PriorityChain s={s} esi={c.esi_level} conflicts={c.conflicts} onSelect={id => select(id)} />
            </div>
            {s.esi_rationale && <p className="mt-3 text-xs leading-relaxed text-slate-500">{s.esi_rationale}</p>}
            <div className="mt-3 flex flex-wrap gap-1.5">
              <Badge tone={s.uncertainty.level === 'low' ? 'emerald' : s.uncertainty.level === 'medium' ? 'amber' : 'rose'}>{s.uncertainty.level} uncertainty</Badge>
              {s.uncertainty.reasons.map(r => (
                <Badge key={r}>{r}</Badge>
              ))}
            </div>
            {s.clinical_pathways.length > 0 && (
              <div className="mt-4 space-y-2.5 border-t border-line pt-3">
                {s.clinical_pathways.map((p, i) => (
                  <div key={i} className="space-y-1">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-700">{p.name}</span>
                      <span className="font-mono text-slate-500">{p.relevance}</span>
                    </div>
                    <Bar value={p.relevance} tone={i === 0 ? 'teal' : 'sky'} />
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel title="Alerts, conflicts & gaps" icon={<Icon d={ICONS.alert} />}>
            <div className="space-y-2">
              {s.red_flags.map((f, i) => (
                <button key={i} onClick={() => f.source_id && select(f.source_id, f.excerpt)} className="block w-full rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-left transition hover:border-rose-300">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-rose-900">{f.label}</span>
                    <span className="flex shrink-0 gap-1">
                      <Badge tone={f.origin === 'rule' ? 'rose' : 'violet'}>{f.origin === 'rule' ? `Rule ≤${f.esi_floor}` : 'AI'}</Badge>
                      <SourceChip id={f.source_id} sources={s.sources} />
                    </span>
                  </div>
                  {f.excerpt && <p className="mt-1 line-clamp-2 text-[12px] italic text-rose-700/80">“{f.excerpt}”</p>}
                </button>
              ))}
              {c.conflicts.map((cf, i) => (
                <div key={i} className="rounded-lg border border-amber-200 bg-amber-50/70 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-amber-900">{cf.flag}</span>
                    <span className="flex shrink-0 gap-1">
                      {[...new Set(cf.source_ids ?? [])].map(id => (
                        <SourceChip key={id} id={id} sources={s.sources} onSelect={x => select(x)} />
                      ))}
                    </span>
                  </div>
                  {cf.detail && <p className="mt-1 text-[12px] text-slate-500">{cf.detail}</p>}
                </div>
              ))}
              {s.red_flags.length === 0 && c.conflicts.length === 0 && <p className="text-sm text-slate-500">No flags.</p>}
              {c.missing_info.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {c.missing_info.map(m => (
                    <Badge key={m} tone="amber">
                      Missing: {m}
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </Panel>

          <Panel title="Clinician review" icon={<Icon d={ICONS.edit} />} right={s.review && <Badge tone="emerald">{s.review.decision} · {ROLE_LABEL[s.review.reviewer_role as Role] ?? s.review.reviewer_role}</Badge>}>
            <div className="space-y-3">
              <label className="block">
                <span className="mb-1 flex justify-between text-[12px] font-medium text-slate-500">
                  Referral / triage note (AI draft — edit before finalising)
                  <span className="text-slate-400">SBAR</span>
                </span>
                <textarea value={note} onChange={e => setNote(e.target.value)} rows={7} className="cf-input text-xs leading-relaxed" />
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-slate-500">Final ESI</span>
                {[1, 2, 3, 4, 5].map(n => (
                  <button key={n} disabled={!isPhysician} onClick={() => setFinalEsi(n)} className={cx('size-8 rounded-lg font-mono text-sm font-semibold ring-1 ring-inset transition disabled:cursor-not-allowed disabled:opacity-40', finalEsi === n ? 'bg-ink text-white ring-ink' : 'text-slate-700 ring-slate-200 hover:ring-slate-400')}>
                    {n}
                  </button>
                ))}
              </div>
              {changedEsi && <input value={reason} onChange={e => setReason(e.target.value)} placeholder={`Reason for overriding ESI ${c.esi_level} → ${finalEsi} (required)`} className="cf-input text-xs" />}
              <div className="flex flex-wrap gap-2">
                <button onClick={() => act('save_draft')} disabled={!!busy} className="rounded-lg bg-slate-100 px-3 py-2 text-xs font-semibold text-ink hover:bg-slate-200 disabled:opacity-40">
                  {busy === 'save_draft' ? 'Saving…' : 'Save draft'}
                </button>
                <button onClick={() => act(changedEsi ? 'override' : 'approve')} disabled={!!busy || !isPhysician || (changedEsi && reason.trim().length < 5)} title={isPhysician ? '' : 'Only a physician can finalise'} className={cx('flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40', changedEsi ? 'bg-amber-400 text-black hover:bg-amber-300' : 'bg-brand text-white hover:bg-brand-hover')}>
                  <Icon d={ICONS.check} />
                  {busy === 'approve' || busy === 'override' ? 'Finalising…' : changedEsi ? 'Override & finalise' : 'Approve & finalise'}
                </button>
                {isPhysician && (
                  <button onClick={remove} disabled={!!busy} className="ml-auto flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-40">
                    <Icon d={ICONS.trash} /> Delete record
                  </button>
                )}
              </div>
              {!isPhysician && <p className="text-[12px] text-slate-500">Triage nurses can edit and save the draft. Finalising requires a physician.</p>}
              {msg && <p className={cx('cf-rise text-xs', msg.ok ? 'text-brand' : 'text-rose-600')}>{msg.text}</p>}
            </div>
          </Panel>

          <Panel title="Audit trail" icon={<Icon d={ICONS.clock} />}>
            {s.audit.length === 0 ? (
              <p className="text-sm text-slate-500">No audit events (legacy record).</p>
            ) : (
              <ol data-lenis-prevent className="max-h-64 space-y-2 overflow-y-auto pr-1">
                {[...s.audit].reverse().map((a, i) => (
                  <li key={i} className="flex gap-2.5 text-xs">
                    <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-slate-300" />
                    <div className="min-w-0">
                      <p className="text-slate-700">
                        <span className="font-mono text-[12px] text-brand">{a.actor}</span> · {a.action.replace(/_/g, ' ')}
                      </p>
                      <p className="truncate text-[12px] text-slate-500">
                        {new Date(a.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'medium' })}
                        {a.detail ? ` · ${a.detail}` : ''}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Panel>

          {s.ai_meta && (
            <Panel title="Model routing" icon={<Icon d={ICONS.route} />}>
              <p className="text-xs text-slate-700">{s.ai_meta.router}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {s.ai_meta.models.map(m => (
                  <Badge key={m}>{m}</Badge>
                ))}
              </div>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                {(
                  [
                    ['Guard', s.ai_meta.latency_ms.guard],
                    ['Vision', s.ai_meta.latency_ms.vision],
                    ['SLM', s.ai_meta.latency_ms.llm],
                    ['Total', s.ai_meta.latency_ms.total],
                  ] as const
                ).map(([l, v]) => (
                  <div key={l} className="rounded-lg bg-mist py-1.5">
                    <p className="text-[11px] text-slate-500">{l}</p>
                    <p className="font-mono text-xs text-ink">{v !== undefined ? `${v}ms` : '—'}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-[11px] text-slate-400">
                Prompt Guard max score {((s.ai_meta.prompt_guard_score ?? 0) * 100).toFixed(1)}% · {s.ai_meta.rules_version}
                {s.ai_meta.fallback_used ? ' · rules-only fallback' : ''}
              </p>
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
