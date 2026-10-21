'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState, type ReactNode } from 'react';
import { ESI_LABELS, type Source } from '@/lib/triage/types';

export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/* ── Bento panel ─────────────────────────────────────── */
export function Panel({ id, title, icon, right, className, children, delay = 0 }: { id?: string; title?: string; icon?: ReactNode; right?: ReactNode; className?: string; children: ReactNode; delay?: number }) {
  return (
    <section id={id} className={cx('cf-panel cf-rise rounded-[28px] p-5 sm:p-6 min-w-0 scroll-mt-24 transition-shadow duration-500', className)} style={{ animationDelay: `${delay}ms` }}>
      {title && (
        <header className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-ink">
            {icon && <span className="text-brand">{icon}</span>}
            {title}
          </h2>
          {right}
        </header>
      )}
      {children}
    </section>
  );
}

/* ── Badges ──────────────────────────────────────────── */
const TONES = {
  zinc: 'bg-slate-100 text-slate-700 ring-slate-200',
  teal: 'bg-mint text-brand ring-brand/15',
  rose: 'bg-rose-50 text-rose-700 ring-rose-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  sky: 'bg-sky-50 text-sky-700 ring-sky-200',
  violet: 'bg-violet-50 text-violet-700 ring-violet-200',
  emerald: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
} as const;
export type Tone = keyof typeof TONES;

export function Badge({ tone = 'zinc', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[12px] font-medium ring-1 ring-inset', TONES[tone], className)}>{children}</span>;
}

export const esiTone = (esi?: number | null): Tone => (!esi ? 'zinc' : esi <= 2 ? 'rose' : esi === 3 ? 'amber' : 'teal');
const ESI_BAR = ['', 'bg-rose-500', 'bg-rose-400', 'bg-amber-400', 'bg-brand', 'bg-brand'];

/* ── Animated count-up ───────────────────────────────── */
export function useCountUp(target: number, ms = 600) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const t0 = performance.now();
    const from = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(Math.round(from + (target - from) * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return v;
}

/* ── ESI meter: 5 segments, most urgent on the left ──── */
export function EsiMeter(props: { esi: number; size?: 'lg' | 'sm' }) {
  // Remount on change so the scoring animation replays from the top.
  return <EsiMeterInner key={props.esi} {...props} />;
}

function EsiMeterInner({ esi, size = 'lg' }: { esi: number; size?: 'lg' | 'sm' }) {
  const [shown, setShown] = useState(6);
  useEffect(() => {
    // "Calculate" from 5 down to the final level for a scoring micro-animation.
    if (esi > 5) return;
    const id = setInterval(() => setShown(n => (n - 1 <= esi ? (clearInterval(id), esi) : n - 1)), 110);
    return () => clearInterval(id);
  }, [esi]);
  const lit = (i: number) => i >= shown && shown <= 5;
  return (
    <div className={size === 'lg' ? 'space-y-2' : 'space-y-1'}>
      <div className="flex gap-1">
        {[1, 2, 3, 4, 5].map(i => (
          <div key={i} className={cx('flex-1 rounded-sm transition-all duration-300', size === 'lg' ? 'h-2.5' : 'h-1.5', i === esi && shown === esi ? ESI_BAR[i] : lit(i) ? 'bg-slate-300' : 'bg-slate-100')} />
        ))}
      </div>
      {size === 'lg' && (
        <div className="flex justify-between text-[11px] font-medium uppercase tracking-wider text-slate-500">
          <span>1 · Resus</span>
          <span>5 · Non-urgent</span>
        </div>
      )}
    </div>
  );
}

export function EsiPill({ esi, pulse }: { esi?: number | null; pulse?: boolean }) {
  return (
    <span className={cx('inline-flex h-7 min-w-7 items-center justify-center rounded-lg px-1.5 font-mono text-xs font-bold ring-1 ring-inset', TONES[esiTone(esi)], pulse && 'cf-ring-urgent')} title={esi ? `ESI ${esi} · ${ESI_LABELS[esi]}` : 'Not triaged'}>
      {esi ?? '–'}
    </span>
  );
}

/* ── Skeletons ───────────────────────────────────────── */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('cf-shimmer rounded-md', className)} />;
}

/* ── Live waveform driven by real mic levels ─────────── */
export function Waveform({ levels, active }: { levels: number[]; active: boolean }) {
  return (
    <div className="flex h-8 items-center gap-[3px]" aria-hidden>
      {levels.map((l, i) => (
        <span key={i} className={cx('w-[3px] rounded-full transition-[height] duration-75', active ? 'bg-rose-400' : 'bg-slate-300')} style={{ height: `${Math.max(10, Math.min(100, l * 100))}%` }} />
      ))}
    </div>
  );
}

/* ── Source chips (evidence links) ───────────────────── */
const SOURCE_TONE: Record<string, Tone> = { text: 'sky', voice: 'violet', report: 'amber', image: 'emerald', followup: 'teal' };
export function SourceChip({ id, sources, onSelect, active }: { id?: string; sources?: Source[]; onSelect?: (id: string) => void; active?: boolean }) {
  if (!id) return null;
  const src = sources?.find(s => s.id === id);
  const tone = SOURCE_TONE[src?.type ?? 'text'];
  const title = src ? `${src.label}${src.confidence !== undefined ? ` · ${(src.confidence * 100).toFixed(0)}% confidence` : ''}` : id;
  // Static chip (no handler) renders as a span so it can sit inside other buttons.
  if (!onSelect) return <span title={title} className={cx('inline-flex items-center rounded px-1 py-px font-mono text-[11px] font-semibold ring-1 ring-inset', TONES[tone])}>{id}</span>;
  return (
    <button
      type="button"
      onClick={() => onSelect?.(id)}
      title={src ? `${src.label}${src.confidence !== undefined ? ` · ${(src.confidence * 100).toFixed(0)}% confidence` : ''}` : id}
      className={cx('inline-flex items-center rounded px-1 py-px font-mono text-[11px] font-semibold ring-1 ring-inset transition hover:brightness-125', TONES[tone], active && 'ring-2 ring-slate-500', !onSelect && 'cursor-default')}
    >
      {id}
    </button>
  );
}

export function ConfidenceBadge({ value }: { value?: number }) {
  if (value === undefined) return null;
  const pct = Math.round(value * 100);
  return <Badge tone={pct >= 75 ? 'emerald' : pct >= 60 ? 'amber' : 'rose'}>{pct}% conf.</Badge>;
}

/* ── Pipeline tracker (shown while Groq is processing) ─ */
export function Pipeline({ steps, active }: { steps: { label: string; detail: string }[]; active: number }) {
  return (
    <ol className="space-y-2.5">
      {steps.map((s, i) => {
        const state = i < active ? 'done' : i === active ? 'active' : 'todo';
        return (
          <li key={s.label} className="flex items-start gap-3">
            <span className={cx('mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ring-1', state === 'done' && 'bg-mint text-brand ring-brand/40', state === 'active' && 'bg-white text-ink ring-brand/50', state === 'todo' && 'text-slate-400 ring-slate-200')}>
              {state === 'done' ? '✓' : state === 'active' ? <span className="size-2 animate-ping rounded-full bg-brand" /> : i + 1}
            </span>
            <div className="min-w-0">
              <p className={cx('text-sm font-medium', state === 'active' ? 'cf-shimmer-text' : state === 'done' ? 'text-slate-700' : 'text-slate-400')}>{s.label}</p>
              <p className="text-[12px] text-slate-500">{s.detail}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

/* ── Animated progress bar ───────────────────────────── */
export function Bar({ value, tone = 'teal' }: { value: number; tone?: 'teal' | 'sky' | 'zinc' | 'amber' }) {
  const [w, setW] = useState(0);
  useEffect(() => {
    const id = requestAnimationFrame(() => setW(value));
    return () => cancelAnimationFrame(id);
  }, [value]);
  const color = { teal: 'bg-brand', sky: 'bg-sky-400', zinc: 'bg-slate-400', amber: 'bg-amber-400' }[tone];
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={cx('h-full rounded-full transition-[width] duration-700 ease-out', color)} style={{ width: `${Math.max(2, Math.min(100, w))}%` }} />
    </div>
  );
}

/* ── App chrome ──────────────────────────────────────── */
export function Logo({ light }: { light?: boolean }) {
  return (
    <Link href="/" className={cx('flex items-center gap-2 text-[22px] font-bold tracking-[-0.04em]', light ? 'text-white' : 'text-ink')} aria-label="CareFlow home">
      <svg viewBox="0 0 28 28" className="size-6" fill="none" aria-hidden>
        <path d="M14 2c.9 5.6 3.4 8.6 8.6 9.6l3.4.4-3.4.4C17.4 13.4 14.9 16.4 14 22c-.9-5.6-3.4-8.6-8.6-9.6L2 12l3.4-.4C10.6 10.6 13.1 7.6 14 2Z" fill="currentColor" />
        <circle cx="22.5" cy="22.5" r="2.5" fill={light ? '#9fe3d1' : '#0b4f4a'} />
      </svg>
      <span>
        careflow<span className={light ? 'text-[#9fe3d1]' : 'text-brand'}>.</span>
      </span>
    </Link>
  );
}

// variant="overlay": transparent over a hero photo, turns solid white once the page scrolls.
export function AppNav({ variant = 'solid' }: { variant?: 'solid' | 'overlay' }) {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    if (variant !== 'overlay') return;
    const on = () => setScrolled(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, [variant]);
  const clear = variant === 'overlay' && !scrolled;
  const link = (href: string, label: string) => (
    <Link href={href} className={cx('text-[14px] font-medium transition', clear ? 'text-white/85 hover:text-white' : path === href ? 'text-ink' : 'text-slate-500 hover:text-ink')}>
      {label}
    </Link>
  );
  return (
    <nav className={cx('top-0 z-40 w-full transition-colors duration-300', variant === 'overlay' ? 'fixed' : 'sticky', clear ? 'bg-transparent' : 'border-b border-line bg-white/90 backdrop-blur-xl')}>
      <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-5 sm:px-8">
        <Logo light={clear} />
        <div className="hidden items-center gap-8 md:flex">
          {link('/#how', 'How it works')}
          {link('/#safety', 'Safety')}
          {link('/evaluation', 'Benchmark')}
          {link('/dashboard', 'Clinician console')}
        </div>
        <div className="flex items-center gap-2">
          <Link href="/dashboard" className={cx('hidden rounded-full px-4 py-2 text-[14px] font-medium transition sm:inline-flex', clear ? 'text-white hover:bg-white/10' : 'text-ink hover:bg-mist')}>
            Clinician sign-in
          </Link>
          <Link href="/#intake-form" className={cx('whitespace-nowrap rounded-full px-4 py-2 text-[14px] font-semibold transition', clear ? 'bg-white text-ink hover:bg-white/90' : 'bg-ink text-white hover:bg-ink/85')}>
            Start assessment
          </Link>
        </div>
      </div>
    </nav>
  );
}

export function Icon({ d, className = 'size-3.5' }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  );
}

export const ICONS = {
  mic: 'M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3ZM19 10v2a7 7 0 0 1-14 0v-2M12 19v3',
  file: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8zM14 2v6h6M8 13h8M8 17h5',
  alert: 'M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0ZM12 9v4M12 17h.01',
  route: 'M6 19a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM18 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6ZM9 16h6a3 3 0 0 0 0-6h-3',
  chat: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  pulse: 'M3 12h4l2-5 4 10 2-5h6',
  user: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20ZM12 6v6l4 2',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  speaker: 'M11 5 6 9H2v6h4l5 4V5zM15.5 8.5a5 5 0 0 1 0 7',
  trash: 'M3 6h18M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6M10 11v6M14 11v6M9 6V4h6v2',
  check: 'M20 6 9 17l-5-5',
  edit: 'M12 20h9M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4z',
  layers: 'M12 2 2 7l10 5 10-5-10-5ZM2 17l10 5 10-5M2 12l10 5 10-5',
  x: 'M18 6 6 18M6 6l12 12',
};

/* ── "Why this priority?" — the evidence chain behind the ESI ── */
type ChainSummary = {
  esi_ai: number | null;
  esi_rules: number | null;
  red_flags: { label: string; origin: 'rule' | 'ai'; esi_floor?: number; source_id?: string }[];
  sources?: Source[];
  review?: { final_esi: number; decision: string; reviewer_role: string };
};
export function PriorityChain({ s, esi, conflicts, onSelect }: { s: ChainSummary; esi: number; conflicts: { kind: string; flag: string }[]; onSelect?: (id: string) => void }) {
  const steps: { tone: Tone; text: ReactNode; chip?: string }[] = [];
  steps.push({ tone: 'violet', text: s.esi_ai ? <>AI (GPT-OSS-20B) proposed <b>ESI {s.esi_ai}</b></> : <>AI unavailable — conservative default applied</> });
  for (const f of s.red_flags) {
    steps.push(
      f.origin === 'rule'
        ? { tone: 'rose', text: <>Rule: {f.label} → floor <b>ESI {f.esi_floor}</b></>, chip: f.source_id }
        : { tone: 'amber', text: <>Signal: {f.label}</>, chip: f.source_id },
    );
  }
  for (const c of conflicts.filter(c => c.kind === 'escalation' || c.kind === 'injection')) steps.push({ tone: c.kind === 'injection' ? 'violet' : 'rose', text: c.flag });
  const final = s.review
    ? <>Physician {s.review.decision} → <b>ESI {s.review.final_esi}</b></>
    : <>Final <b>ESI {esi}</b> · {ESI_LABELS[esi]} — the most urgent of AI and rules wins</>;
  return (
    <ol className="relative space-y-2 border-l border-line pl-4">
      {steps.map((st, i) => (
        <li key={i} className="relative text-[13px] leading-snug text-slate-700">
          <span className={cx('absolute -left-[21px] top-1 size-2.5 rounded-full ring-2 ring-white', st.tone === 'rose' ? 'bg-rose-500' : st.tone === 'amber' ? 'bg-amber-500' : 'bg-violet-500')} />
          <span className="mr-1.5">{st.text}</span>
          <SourceChip id={st.chip} sources={s.sources} onSelect={onSelect} />
        </li>
      ))}
      <li className="relative">
        <span className="absolute -left-[22px] top-0.5 size-3 rounded-full bg-ink ring-2 ring-white" />
        <span className={cx('inline-block rounded-lg px-2 py-1 text-[13px] ring-1 ring-inset', TONES[esiTone(s.review?.final_esi ?? esi)])}>{final}</span>
      </li>
    </ol>
  );
}
