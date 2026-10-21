'use client';

/* eslint-disable @next/next/no-img-element -- remote editorial photography, sized by CSS */
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { Badge, cx, Icon, ICONS, Logo, PriorityChain, SourceChip } from './ui';
import AnimatedContent from '@/components/reactbits/AnimatedContent';
import BlurText from '@/components/reactbits/BlurText';
import CountUp from '@/components/reactbits/CountUp';
import Magnet from '@/components/reactbits/Magnet';
import ShinyText from '@/components/reactbits/ShinyText';
import SpotlightCard from '@/components/reactbits/SpotlightCard';

// Unsplash photography (free to use under the Unsplash License).
const img = (id: string, w: number) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=${w}&q=72`;
export const PHOTOS = {
  hero: 'photo-1758691462321-9b6c98c40f7e', // doctor in conversation with an elderly patient
  consult: 'photo-1596522868339-a476e327e5e2', // caregiver listening to an older man
  doctorRed: 'photo-1659353888906-adb3e0041693', // Indian doctor on a red backdrop
  scans: 'photo-1758691462353-36b215702253', // doctor explaining scans on a tablet
  stethYellow: 'photo-1655313719612-8248b2c4d1e7',
  stethBlue: 'photo-1655913197692-012897652d13',
  tablet: 'photo-1666886573531-48d2e3c2b684', // clinician reviewing on a tablet
  corridor: 'photo-1517120026326-d87759a7b63b', // busy hospital corridor
  ward: 'photo-1710074213374-e68503a1b795',
};

function Photo({ id, w, alt, className, priority }: { id: string; w: number; alt: string; className?: string; priority?: boolean }) {
  return <img src={img(id, w)} alt={alt} loading={priority ? "eager" : "lazy"} fetchPriority={priority ? "high" : "auto"} decoding="async" className={cx('bg-[#cfd8d6] object-cover', className)} />;
}

/* Medical line art: an ECG trace that draws itself */
export function Ecg({ className, stroke = '#0b4f4a' }: { className?: string; stroke?: string }) {
  return (
    <svg viewBox="0 0 1200 120" preserveAspectRatio="none" className={className} aria-hidden>
      <path
        className="cf-ecg"
        d="M0 70 H260 l18 -6 l14 6 H360 l12 -48 l16 92 l14 -64 l10 20 H520 l20 -10 l20 10 H700 l12 -48 l16 92 l14 -64 l10 20 H860 l18 -6 l14 6 H1200"
        fill="none"
        stroke={stroke}
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

const QUOTES = [
  { text: 'मुझे दो दिन से तेज़ बुखार है', lang: 'Hindi · voice note', tone: 'bg-brand', delay: '0s', pos: 'right-[6%] top-[22%]' },
  { text: 'Left chest mein bhari pain ho raha hai…', lang: 'Hinglish · flagged ESI ≤ 2', tone: 'bg-rose-500', delay: '1.2s', pos: 'right-[16%] top-[40%]' },
  { text: 'माझ्या पोटात उजव्या बाजूला दुखत आहे', lang: 'Marathi · typed', tone: 'bg-amber-500', delay: '2.1s', pos: 'right-[4%] top-[57%]' },
];

export function Hero() {
  return (
    <section className="relative isolate overflow-hidden">
      <div className="relative h-[min(92svh,860px)] min-h-[620px] w-full">
        <Photo priority id={PHOTOS.hero} w={1600} alt="A doctor in conversation with an elderly patient" className="cf-ken absolute inset-0 size-full" />
        <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-black/10 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-[58%] bg-gradient-to-b from-transparent via-white/75 to-white" />

        {/* floating multilingual quotes — illustrative */}
        <div className="pointer-events-none absolute inset-0 hidden lg:block">
          {QUOTES.map(q => (
            <div key={q.text} className={cx('cf-float absolute max-w-[300px] rounded-2xl bg-white/95 p-3.5 shadow-[0_20px_50px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/5 will-change-transform', q.pos)} style={{ animationDelay: q.delay }}>
              <p className="text-[15px] font-medium leading-snug text-ink">“{q.text}”</p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <span className={cx('size-1.5 rounded-full', q.tone)} /> {q.lang}
              </p>
            </div>
          ))}
        </div>

        <div className="absolute inset-x-0 bottom-0 mx-auto max-w-[1320px] px-5 pb-14 sm:px-8">
          <Ecg className="mb-2 h-10 w-full max-w-[720px] opacity-70" />
          <div role="heading" aria-level={1} className="cf-display flex flex-wrap items-baseline gap-x-[0.24em] text-[clamp(3.2rem,9.5vw,8.6rem)] font-bold text-ink">
            <BlurText text="Triage that" animateBy="words" direction="bottom" trigger="load" delay={110} stepDuration={0.45} blur={14} distance={40} className="!m-0" />
            <BlurText text="listens." animateBy="letters" direction="bottom" trigger="load" delay={55} stepDuration={0.4} blur={12} distance={30} className="!m-0 font-serif font-normal italic tracking-[-0.02em] text-brand" />
          </div>
          <AnimatedContent trigger="mount" delay={0.55} distance={24} blur={8} duration={0.9} className="mt-6 flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
            <p className="max-w-xl text-[17px] leading-relaxed text-slate-600">
              CareFlow turns a patient&apos;s own words — typed, spoken in Hindi, Marathi or Hinglish, or photographed from a report — into a structured, source-linked case, and puts the most urgent patient in front of a clinician first.
            </p>
            <div className="flex shrink-0 gap-2.5">
              <Magnet padding={60} magnetStrength={3} maxOffset={14}>
                <Link href="#intake-form" className="block whitespace-nowrap rounded-full bg-ink px-5 py-3 text-[14px] font-semibold text-white transition-colors hover:bg-ink/85 sm:px-6 sm:py-3.5 sm:text-[15px]">
                  Start an assessment
                </Link>
              </Magnet>
              <Magnet padding={60} magnetStrength={3} maxOffset={14}>
                <Link href="#how" className="block whitespace-nowrap rounded-full border border-slate-300 bg-white/90 px-5 py-3 text-[14px] font-semibold text-ink transition-colors hover:bg-white sm:px-6 sm:py-3.5 sm:text-[15px]">
                  How it works
                </Link>
              </Magnet>
            </div>
          </AnimatedContent>
        </div>
      </div>
    </section>
  );
}

const noop = () => () => {};
// Server HTML (and any no-JS reader, crawler or link preview) gets the real figure; the count-up only runs in the browser.
function Counter({ from, to, prefix, suffix, still }: { from: number; to: number; prefix: string; suffix: string; still?: boolean }) {
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  if (!mounted || still) return <>{prefix}{to}{suffix}</>;
  return <CountUp from={from} to={to} prefix={prefix} suffix={suffix} duration={1.6} trigger="view" />;
}

export function FactRow() {
  const facts = [
    { from: 0, to: 8, prefix: '', suffix: '', label: 'languages, including code-mixed Hinglish' },
    { from: 1, to: 3, prefix: '1–', suffix: ' s', label: 'measured from intake to structured case' },
    { from: 0, to: 22, prefix: '', suffix: 'M', label: 'parameter classifier screens every input' },
    { from: 0, to: 0, prefix: '', suffix: '', label: 'diagnoses — by design, a clinician decides', static: true },
  ];
  return (
    <section className="mx-auto grid max-w-[1320px] grid-cols-2 gap-x-6 gap-y-8 px-5 py-16 sm:px-8 lg:grid-cols-4">
      {facts.map((f, i) => (
        <AnimatedContent key={f.label} distance={30} blur={6} duration={0.9} delay={i * 0.08} className="border-t border-ink/15 pt-5">
          <p className="cf-display text-5xl font-bold tabular-nums text-ink sm:text-6xl">
            <Counter from={f.from} to={f.to} prefix={f.prefix} suffix={f.suffix} still={!!f.static} />
          </p>
          <p className="mt-2 max-w-[220px] text-[15px] leading-snug text-slate-500">{f.label}</p>
        </AnimatedContent>
      ))}
    </section>
  );
}

const STORY = [
  {
    key: 'Listens',
    title: ['Listens in', 'their language.'],
    body: 'Voice notes in eight languages, each kept as its own traceable source with a confidence score. Hinglish stays in Latin script, reports are read on the device, and anything uncertain is flagged — never silently “corrected”.',
    photo: PHOTOS.consult,
    alt: 'A clinician listening carefully to a patient',
  },
  {
    key: 'Flags',
    title: ['Flags what', 'can’t wait.'],
    body: 'Deterministic multilingual rules for chest pain, breathlessness, stroke signs, bleeding and danger-zone vitals run on every case. They can only raise urgency. Injected instructions are caught by a dedicated classifier and held for review.',
    photo: PHOTOS.stethYellow,
    alt: 'A stethoscope on a bright yellow background',
  },
  {
    key: 'Defers',
    title: ['Defers to the', 'clinician.'],
    body: 'CareFlow never diagnoses. It drafts an SBAR referral note with every claim linked to its source; a nurse can edit it, and only a physician can approve or override the priority — with a reason, on the record.',
    photo: PHOTOS.doctorRed,
    alt: 'A doctor in a white coat with a stethoscope',
  },
];

export function Story() {
  const [i, setI] = useState(0);
  const s = STORY[i];
  return (
    <section className="px-3 sm:px-5">
      <AnimatedContent distance={80} scale={0.94} duration={1.1} ease="power3.out" threshold={0.15} className="relative mx-auto max-w-[1400px] overflow-hidden rounded-[40px] bg-[#0b3b3c] text-white">
        <Ecg className="pointer-events-none absolute inset-x-0 bottom-8 h-24 w-full opacity-20" stroke="#9fe3d1" />
        <div className="relative grid gap-10 p-6 sm:p-12 lg:grid-cols-2 lg:gap-16 lg:p-16">
          <div className="flex flex-col">
            <div className="flex gap-2" role="tablist" aria-label="What CareFlow does">
              {STORY.map((t, j) => (
                <button key={t.key} role="tab" aria-selected={i === j} onClick={() => setI(j)} className={cx('rounded-full px-5 py-2 text-[15px] font-medium transition', i === j ? 'bg-white text-[#0b3b3c]' : 'text-white/75 ring-1 ring-inset ring-white/25 hover:text-white')}>
                  {t.key}
                </button>
              ))}
            </div>
            <h2 key={s.key} className="cf-display cf-rise mt-12 text-[clamp(2.8rem,6vw,5.6rem)] font-bold">
              {s.title[0]}
              <br />
              <span className="font-serif font-normal italic tracking-[-0.02em] text-[#9fe3d1]">{s.title[1]}</span>
            </h2>
            <p key={s.key + 'b'} className="cf-rise mt-8 max-w-lg text-[17px] leading-relaxed text-white/75" style={{ animationDelay: '80ms' }}>
              {s.body}
            </p>
          </div>
          <div className="relative aspect-[4/5] overflow-hidden rounded-[32px] lg:aspect-auto lg:min-h-[560px]">
            {STORY.map((t, j) => (
              <Photo key={t.key} id={t.photo} w={960} alt={t.alt} className={cx('absolute inset-0 size-full transition-all duration-700', i === j ? 'scale-100 opacity-100' : 'scale-105 opacity-0')} />
            ))}
          </div>
        </div>
      </AnimatedContent>
    </section>
  );
}

const STEPS = [
  { n: '01', t: 'Describe it, your way', d: 'Type, speak or photograph a report. Explicit consent is recorded before anything is processed.', photo: PHOTOS.corridor, alt: 'A busy hospital corridor' },
  { n: '02', t: 'Safety checks run first', d: 'Prompt Guard screens for manipulation while multilingual red-flag rules and vitals thresholds set an urgency floor.', photo: PHOTOS.stethBlue, alt: 'A stethoscope on a pale blue background' },
  { n: '03', t: 'A small model structures it', d: 'GPT-OSS-20B builds the summary, timeline, ESI proposal and follow-up questions — validated and scrubbed of diagnoses.', photo: PHOTOS.ward, alt: 'A bright, quiet hospital ward' },
  { n: '04', t: 'A clinician decides', d: 'The case joins a queue sorted by urgency. A physician reviews the evidence and approves or overrides.', photo: PHOTOS.scans, alt: 'A doctor explaining results to a patient on a tablet' },
];

export function HowItWorks() {
  return (
    <section id="how" className="mx-auto max-w-[1320px] scroll-mt-20 px-5 py-24 sm:px-8">
      <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
        <AnimatedContent distance={40} blur={8} duration={1}>
          <h2 className="cf-display max-w-3xl text-[clamp(2.6rem,5.5vw,4.8rem)] font-bold text-ink">
            From first words to a <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">clinician&apos;s sign-off.</span>
          </h2>
        </AnimatedContent>
        <p className="max-w-sm text-[16px] leading-relaxed text-slate-500">Four steps, about two seconds of compute, and a human at the end of every one of them.</p>
      </div>
      <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <AnimatedContent key={s.n} distance={60} blur={6} duration={1} delay={i * 0.12} className="group">
            <div className="overflow-hidden rounded-[28px]">
              {s.n === '02' ? <SafetyShot /> : s.n === '03' ? <StructureShot /> : <Photo id={s.photo} w={600} alt={s.alt} className="aspect-[4/5] w-full transition duration-700 group-hover:scale-[1.04]" />}
            </div>
            <p className="mt-5 font-mono text-[13px] text-brand">{s.n}</p>
            <h3 className="mt-1 text-[21px] font-semibold tracking-tight text-ink">{s.t}</h3>
            <p className="mt-2 text-[15px] leading-relaxed text-slate-500">{s.d}</p>
          </AnimatedContent>
        ))}
      </div>
    </section>
  );
}

const GUARDS = [
  [ICONS.shield, 'Non-diagnostic by construction', 'Outputs ESI 1–5 and routing only. A post-filter removes diagnosis and medication wording.'],
  [ICONS.alert, 'Rules can only escalate', 'Deterministic red-flag rules run on every case and can never lower the model’s urgency.'],
  [ICONS.layers, 'Every claim has a source', 'Flags and timeline events link to the exact excerpt in a message, voice note or report.'],
  [ICONS.pulse, 'No fake defaults', 'No score is shown before analysis. If the AI is unavailable the case is treated as high-risk (ESI 2); unclear input is never rated “non-urgent”.'],
  [ICONS.user, 'Role-based review', 'Nurses edit drafts; only physicians finalise. Every action lands in an audit trail.'],
  [ICONS.trash, 'Consent & erasure', 'DPDP consent is enforced by the server. Patients can withdraw and delete in one click.'],
] as const;

export function SafetySection() {
  return (
    <section id="safety" className="scroll-mt-20 bg-mist py-24">
      <div className="mx-auto grid max-w-[1320px] gap-14 px-5 sm:px-8 lg:grid-cols-[1.1fr_1fr]">
        <div>
          <ShinyText text="Safety, by design" color="#0b4f4a" shineColor="#7fd6c0" speed={3} className="text-[14px] font-semibold" />
          <AnimatedContent distance={40} blur={8} duration={1}>
            <h2 className="cf-display mt-4 text-[clamp(2.6rem,5vw,4.4rem)] font-bold text-ink">
              The AI structures. The rules protect. <span className="font-serif font-normal italic tracking-[-0.02em] text-brand">The clinician decides.</span>
            </h2>
          </AnimatedContent>
          <AnimatedContent distance={40} duration={1} className="mt-10">
            <ProductShot />
          </AnimatedContent>
        </div>
        <ul className="grid content-start gap-3 sm:grid-cols-2 lg:mt-24">
          {GUARDS.map(([d, t, b], i) => (
            <AnimatedContent key={t} distance={30} duration={0.8} delay={(i % 2) * 0.08 + Math.floor(i / 2) * 0.06}>
            <SpotlightCard theme="light" spotlightColor="rgba(11, 79, 74, 0.16)" spotlightSize={320} className="h-full !rounded-[24px] !p-6">
              <span className="flex size-10 items-center justify-center rounded-full bg-mint text-brand">
                <Icon d={d} className="size-[18px]" />
              </span>
              <p className="mt-4 text-[16px] font-semibold tracking-tight text-ink">{t}</p>
              <p className="mt-1.5 text-[14px] leading-relaxed text-slate-500">{b}</p>
            </SpotlightCard>
            </AnimatedContent>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="relative overflow-hidden bg-ink text-white">
      <div className="mx-auto max-w-[1320px] px-5 pt-16 sm:px-8">
        <div className="flex flex-col justify-between gap-10 md:flex-row">
          <div className="max-w-sm space-y-4">
            <Logo light />
            <p className="text-[14px] leading-relaxed text-white/60">A non-diagnostic, human-in-the-loop triage assistant. Built for Problem Statement 4 · Tredence × IIT (BHU) Hackathon 2026.</p>
          </div>
          <div className="grid grid-cols-2 gap-10 text-[14px]">
            <div className="space-y-2.5">
              <p className="text-white/40">Product</p>
              <Link href="/#intake" className="block text-white/80 hover:text-white">Patient intake</Link>
              <Link href="/dashboard" className="block text-white/80 hover:text-white">Clinician console</Link>
              <Link href="/#safety" className="block text-white/80 hover:text-white">Safety</Link>
            </div>
            <div className="space-y-2.5">
              <p className="text-white/40">In an emergency</p>
              <p className="text-white/80">Call <span className="font-semibold text-white">108</span></p>
              <p className="max-w-[180px] text-white/50">CareFlow does not replace emergency services or medical advice.</p>
            </div>
          </div>
        </div>
        <p aria-hidden className="cf-display mt-16 select-none text-[clamp(5rem,21vw,19rem)] font-bold text-white/[0.07]">
          careflow.
        </p>
        <div className="flex flex-col justify-between gap-2 border-t border-white/10 py-6 text-[12px] text-white/40 sm:flex-row">
          <span>Photography via Unsplash.</span>
          <span>Prototype — not clinically validated.</span>
        </div>
      </div>
    </footer>
  );
}

/* A real-component product shot of a case, as the clinician console renders it (example data, not a patient). */
const SHOT_SOURCES = [
  { id: 'S1', type: 'text' as const, label: 'Patient message', text: '' },
  { id: 'R1', type: 'report' as const, label: 'Handwritten prescription (vision transcription)', text: '', confidence: 0.72 },
];
function ProductShot() {
  return (
    <div className="relative overflow-hidden rounded-[32px] bg-[#0b3b3c] p-5 sm:p-7">
      <Ecg className="pointer-events-none absolute inset-x-0 top-6 h-16 w-full opacity-20" stroke="#9fe3d1" />
      <div className="relative rounded-[22px] bg-white p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.5)]">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="cf-ring-urgent flex size-9 items-center justify-center rounded-xl bg-rose-50 font-mono text-sm font-bold text-rose-700 ring-1 ring-rose-200">2</span>
            <div>
              <p className="text-[15px] font-semibold text-ink">Example case · 54 M · Hinglish</p>
              <p className="text-[12px] text-slate-500">Chest pain with sweating · arrived 4m ago</p>
            </div>
          </div>
          <Badge tone="rose">due in 6m</Badge>
        </div>
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-rose-50 px-3 py-2 text-[13px] text-rose-900 ring-1 ring-rose-200">
            <span>Chest pain / pressure</span>
            <span className="flex items-center gap-1"><Badge tone="rose">Rule · ESI≤2</Badge><SourceChip id="S1" sources={SHOT_SOURCES} /></span>
          </div>
          <div className="flex items-center justify-between gap-2 rounded-xl bg-amber-50 px-3 py-2 text-[13px] text-amber-900 ring-1 ring-amber-200">
            <span>Handwritten prescription — verify against the original</span>
            <SourceChip id="R1" sources={SHOT_SOURCES} />
          </div>
        </div>
        <div className="mt-4 rounded-2xl bg-mist p-4">
          <p className="mb-2.5 text-[12px] font-semibold text-ink">Why this priority?</p>
          <PriorityChain
            s={{ esi_ai: 2, esi_rules: 2, sources: SHOT_SOURCES, red_flags: [{ label: 'Chest pain / pressure', origin: 'rule', esi_floor: 2, source_id: 'S1' }, { label: 'Sweating with chest pain', origin: 'ai', source_id: 'S1' }] }}
            esi={2}
            conflicts={[]}
          />
        </div>
      </div>
      <p className="relative mt-4 text-[12px] text-white/60">The clinician view, rendered with CareFlow&apos;s own components — example data, not a real patient.</p>
    </div>
  );
}

/* Step 2 — the safety layer, as the pipeline reports it (example values). */
function SafetyShot() {
  const row = (label: string, value: string, tone: 'emerald' | 'rose' | 'amber') => (
    <div className="flex items-center justify-between gap-2 rounded-xl bg-white px-3 py-2.5 text-[12px] shadow-[0_1px_2px_rgba(14,26,36,0.06)]">
      <span className="text-slate-600">{label}</span>
      <Badge tone={tone}>{value}</Badge>
    </div>
  );
  return (
    <div className="flex aspect-[4/5] w-full flex-col justify-center gap-2.5 bg-[#e9f2ef] p-5 transition duration-700 group-hover:scale-[1.02]">
      <p className="font-mono text-[11px] text-brand">pipeline · safety layer</p>
      {row('Prompt Guard 2 (22M)', 'injection 0.1%', 'emerald')}
      {row('Personal data masked', '3 identifiers', 'emerald')}
      {row('Rule: chest pain (S1)', 'floor ESI 2', 'rose')}
      {row('Rule: SpO₂ 91% (R1)', 'floor ESI 2', 'rose')}
      {row('Report name vs patient', 'mismatch', 'amber')}
    </div>
  );
}

/* Step 3 — the structured case the SLM returns (example values). */
function StructureShot() {
  return (
    <div className="flex aspect-[4/5] w-full flex-col justify-center gap-3 bg-[#0b3b3c] p-5 text-white transition duration-700 group-hover:scale-[1.02]">
      <p className="font-mono text-[11px] text-[#9fe3d1]">GPT-OSS-20B · 0.9 s</p>
      <div className="rounded-xl bg-white/10 p-3">
        <p className="text-[11px] text-white/60">Chief complaint</p>
        <p className="text-[13px] font-medium">Left chest pain with sweating, 40 min</p>
      </div>
      <div className="rounded-xl bg-white/10 p-3">
        <p className="text-[11px] text-white/60">Timeline</p>
        <p className="text-[12px]">40 min ago · onset of chest pain <SourceChip id="S1" /></p>
      </div>
      <div className="rounded-xl bg-white/10 p-3">
        <p className="text-[11px] text-white/60">Follow-up (Hinglish)</p>
        <p className="text-[12px]">Kya dard baayein haath tak ja raha hai?</p>
      </div>
      <div className="flex items-center justify-between rounded-xl bg-white p-3 text-ink">
        <span className="text-[12px] font-medium">Proposed priority</span>
        <span className="rounded-lg bg-rose-50 px-2 py-0.5 font-mono text-[13px] font-bold text-rose-700 ring-1 ring-rose-200">ESI 2</span>
      </div>
    </div>
  );
}
