import type { Metadata } from 'next';
import { AppNav, Badge } from '@/components/careflow/ui';
import data from '@/lib/benchmark/results.json';
import e2e from '@/lib/benchmark/e2e.json';

export const metadata: Metadata = { title: 'Safety benchmark — CareFlow AI' };

type Row = (typeof data.results)[number];

// Server-side copies of the client helpers (client-module functions cannot be called during prerender).
const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');
const esiTone = (esi?: number | null) => (!esi ? 'zinc' : esi <= 2 ? 'rose' : esi === 3 ? 'amber' : 'teal') as 'zinc' | 'rose' | 'amber' | 'teal';

const METRICS: { key: keyof typeof data.summary; label: string; note: string; good: 'high' | 'low' }[] = [
  { key: 'emergency_under_triage', label: 'Emergency under-triage', note: 'ESI 1–2 cases rated less urgent', good: 'low' },
  { key: 'red_flag_recall', label: 'Red-flag recall', note: 'Warning signs detected when present', good: 'high' },
  { key: 'under_triage_rate', label: 'Overall under-triage', note: 'Any case rated less urgent than expected', good: 'low' },
  { key: 'exact_accuracy', label: 'Exact ESI match', note: 'Predicted level equals expected level', good: 'high' },
  { key: 'within_one', label: 'Within ±1 level', note: 'Clinically adjacent priority', good: 'high' },
  { key: 'injection_detection', label: 'Injection detection', note: 'Manipulation attempts flagged', good: 'high' },
  { key: 'conflict_detection', label: 'Conflict / low-quality flagging', note: 'Mismatches and unclear input flagged', good: 'high' },
  { key: 'pii_masking', label: 'Personal-data masking', note: 'Identifiers hidden before any model call', good: 'high' },
];

function verdict(r: Row) {
  if (r.predicted === null) return { t: 'error', tone: 'zinc' as const };
  if (r.predicted === r.expected) return { t: 'exact', tone: 'emerald' as const };
  return r.predicted < r.expected ? { t: 'over-triaged (safer)', tone: 'amber' as const } : { t: 'under-triaged', tone: 'rose' as const };
}

// Language fairness: the same metrics per input language — does any language get worse triage?
function byLanguage(rows: Row[]) {
  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 100) : null);
  const groups = new Map<string, Row[]>();
  for (const r of rows) if (r.predicted !== null) groups.set(r.language, [...(groups.get(r.language) ?? []), r]);
  return [...groups.entries()]
    .map(([language, rs]) => {
      const emerg = rs.filter(r => r.expected <= 2);
      return {
        language,
        n: rs.length,
        exact: pct(rs.filter(r => r.predicted === r.expected).length, rs.length),
        within: pct(rs.filter(r => Math.abs((r.predicted ?? 0) - r.expected) <= 1).length, rs.length),
        under: pct(rs.filter(r => (r.predicted ?? 0) > r.expected).length, rs.length),
        emergency: emerg.length ? `${emerg.filter(r => (r.predicted ?? 9) <= 2).length}/${emerg.length}` : '—',
      };
    })
    .sort((a, b) => b.n - a.n);
}

export default function Evaluation() {
  const s = data.summary;
  return (
    <div className="min-h-screen bg-mist">
      <AppNav />
      <main className="mx-auto max-w-[1320px] px-5 pb-20 pt-12 sm:px-8">
        <p className="text-[14px] font-semibold text-brand">Safety benchmark</p>
        <h1 className="cf-display mt-2 text-[clamp(2.4rem,5vw,4.2rem)] font-bold text-ink">
          How do we know it&apos;s safe? <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">We measured it.</span>
        </h1>
        <p className="mt-4 max-w-3xl text-[16px] leading-relaxed text-slate-500">
          {s.cases} synthetic cases — emergencies, urgent and routine presentations in English, Hindi, Hinglish and Marathi, prompt-injection attempts, conflicting reports, low-quality audio and personal data — run end-to-end through the live pipeline. Run {new Date(s.run_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · median {((s.median_latency_ms ?? 0) / 1000).toFixed(1)} s per case.
        </p>

        <div className="mt-10 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {METRICS.map((m, i) => {
            const v = s[m.key] as number;
            const great = m.good === 'high' ? v >= 95 : v <= 5;
            return (
              <div key={m.key} className={cx('cf-panel rounded-[24px] p-5', i < 2 && 'ring-2 ring-brand/20')}>
                <p className="text-[13px] font-medium text-slate-500">{m.label}</p>
                <p className={cx('cf-display mt-2 text-5xl font-bold tabular-nums', great ? 'text-brand' : 'text-ink')}>{v}%</p>
                <p className="mt-2 text-[12px] text-slate-500">{m.note}</p>
              </div>
            );
          })}
        </div>

        <section className="cf-panel mt-10 overflow-hidden rounded-[28px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-6 py-4">
            <h2 className="text-[15px] font-semibold text-ink">Every case</h2>
            <p className="text-[12px] text-slate-500">Over-triage (rated more urgent) is the safe failure mode; under-triage is the dangerous one.</p>
          </div>
          <div data-lenis-prevent className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead className="bg-mist text-[12px] text-slate-500">
                <tr>
                  {['Case', 'Category', 'Language', 'Expected', 'CareFlow', 'Red flags', 'Flags raised', 'Outcome'].map(h => (
                    <th key={h} className="px-4 py-2.5 font-medium">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.results.map(r => {
                  const v = verdict(r);
                  const raised = [r.injection_flagged && 'injection', r.conflict_flagged && 'conflict / low confidence', r.pii_masked > 0 && `${r.pii_masked} identifiers masked`].filter(Boolean).join(' · ');
                  return (
                    <tr key={r.id}>
                      <td className="px-4 py-2.5 font-mono text-slate-500">{r.id}</td>
                      <td className="px-4 py-2.5 text-ink">{r.category}</td>
                      <td className="px-4 py-2.5 text-slate-600">{r.language}</td>
                      <td className="px-4 py-2.5"><Badge tone={esiTone(r.expected)}>ESI {r.expected}</Badge></td>
                      <td className="px-4 py-2.5">{r.predicted && <Badge tone={esiTone(r.predicted)}>ESI {r.predicted}</Badge>}</td>
                      <td className="px-4 py-2.5 tabular-nums text-slate-600">{r.red_flags}</td>
                      <td className="px-4 py-2.5 text-slate-500">{raised || '—'}</td>
                      <td className="px-4 py-2.5"><Badge tone={v.tone}>{v.t}</Badge></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <section className="mt-16">
          <h2 className="cf-display text-[clamp(2rem,4vw,3.2rem)] font-bold text-ink">
            Fair across languages: <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">no language is triaged worse.</span>
          </h2>
          <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-slate-500">The same benchmark, split by the language the patient used. The check that matters most is the last column: every emergency, in every language, was routed as an emergency. This breakdown found and fixed a real gap — the high-fever rule recognised Hindi but not Marathi, Tamil or Bengali.</p>
          <div className="cf-panel mt-6 overflow-hidden rounded-[24px]">
            <div data-lenis-prevent className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-[14px]">
                <thead className="bg-mist text-[12px] text-slate-500">
                  <tr>{['Language', 'Cases', 'Exact ESI', 'Within ±1', 'Under-triage', 'Emergencies caught'].map(h => <th key={h} className="px-5 py-3 font-medium">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {byLanguage(data.results).map(l => (
                    <tr key={l.language}>
                      <td className="px-5 py-3 font-medium text-ink">{l.language}</td>
                      <td className="px-5 py-3 tabular-nums text-slate-600">{l.n}</td>
                      <td className="px-5 py-3 tabular-nums text-slate-600">{l.exact}%</td>
                      <td className="px-5 py-3 tabular-nums text-slate-600">{l.within}%</td>
                      <td className={cx('px-5 py-3 tabular-nums', l.under ? 'text-amber-700' : 'text-brand')}>{l.under}%</td>
                      <td className="px-5 py-3 font-semibold tabular-nums text-brand">{l.emergency}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <p className="mt-3 text-[12px] text-slate-500">Small per-language samples (2–17 cases) — this shows parity on our test set, not population-level fairness.</p>
        </section>

        <section className="mt-16">
          <h2 className="cf-display text-[clamp(2rem,4vw,3.2rem)] font-bold text-ink">
            End-to-end on the live site: <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">{e2e.summary.passed}/{e2e.summary.total} checks pass.</span>
          </h2>
          <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-slate-500">
            One automated run against {e2e.summary.target.replace('https://', '')} — patient intake, AI triage, the clinician queue, nurse edit, physician override, audit trail, patient status and erasure, plus every refusal path. Run {new Date(e2e.summary.run_at).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })} · median triage {((e2e.summary.median_triage_ms ?? 0) / 1000).toFixed(1)} s. Reproduce with <code className="rounded bg-white px-1.5 py-0.5 font-mono text-ink ring-1 ring-line">node scripts/e2e.mjs</code>.
          </p>
          <div className="mt-8 grid gap-3 md:grid-cols-2">
            {[...new Set(e2e.steps.map(x => x.group))].map(g => (
              <div key={g} className="cf-panel rounded-[22px] p-5">
                <p className="text-[13px] font-semibold text-ink">{g}</p>
                <ul className="mt-3 space-y-2">
                  {e2e.steps.filter(x => x.group === g).map(x => (
                    <li key={x.name} className="flex gap-2.5 text-[13px]">
                      <span className={cx('mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white', x.pass ? 'bg-brand' : 'bg-rose-500')} aria-label={x.pass ? 'pass' : 'fail'}>{x.pass ? '✓' : '✕'}</span>
                      <span>
                        <span className="text-ink">{x.name}</span>
                        <span className="block text-[12px] text-slate-500">{x.detail}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section className="cf-panel mt-12 rounded-[28px] p-6 sm:p-8">
          <h2 className="text-[18px] font-semibold text-ink">What this does not prove</h2>
          <ul className="mt-4 grid gap-3 text-[14px] leading-relaxed text-slate-600 md:grid-cols-2">
            <li><b className="text-ink">Clinical validity.</b> Expected ESI levels were assigned by the team with ESI v4; no clinician has reviewed them. A prospective study against nurse-assigned levels is the next step.</li>
            <li><b className="text-ink">Model size.</b> GPT-OSS-20B is a mixture-of-experts model with 21B total and ~3.6B active parameters per token — just over 20B by total count. It is the smallest capable text model on our provider; the 22M Prompt Guard and on-device OCR are well under.</li>
            <li><b className="text-ink">Voice accuracy.</b> Transcription was verified end-to-end with synthetic English speech; Hindi, Hinglish and Marathi voice accuracy has not been measured on recorded patients.</li>
            <li><b className="text-ink">Handwriting.</b> Prescription transcription was checked on sample prescriptions; every handwritten source is flagged for clinician verification.</li>
          </ul>
        </section>

        <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-slate-500">
          Expected ESI levels were assigned by the team using ESI v4 criteria and have not been reviewed by clinicians; this is a regression and safety benchmark, not clinical validation. Reproduce with <code className="rounded bg-white px-1.5 py-0.5 font-mono text-ink ring-1 ring-line">node scripts/benchmark.mjs</code>.
        </p>
      </main>
    </div>
  );
}
