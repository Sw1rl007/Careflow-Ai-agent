import type { Metadata } from 'next';
import { AppNav, Badge } from '@/components/careflow/ui';
import data from '@/lib/benchmark/results.json';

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

        <p className="mt-6 max-w-3xl text-[13px] leading-relaxed text-slate-500">
          Expected ESI levels were assigned by the team using ESI v4 criteria and have not been reviewed by clinicians; this is a regression and safety benchmark, not clinical validation. Reproduce with <code className="rounded bg-white px-1.5 py-0.5 font-mono text-ink ring-1 ring-line">node scripts/benchmark.mjs</code>.
        </p>
      </main>
    </div>
  );
}
