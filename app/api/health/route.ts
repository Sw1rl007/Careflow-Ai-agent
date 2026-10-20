import { NextResponse, connection } from 'next/server';
import { groq, MODELS, supabase } from '@/lib/server/clients';


async function timed<T>(fn: () => Promise<T>) {
  const t0 = Date.now();
  try {
    const v = await fn();
    return { ok: true, ms: Date.now() - t0, v };
  } catch {
    return { ok: false, ms: Date.now() - t0, v: null };
  }
}

// Real telemetry for the header: measured round-trips to Groq and Supabase, plus model availability.
export async function GET() {
  await connection();
  const [g, s] = await Promise.all([
    timed(() => groq.models.list({ timeout: 5000, maxRetries: 0 })),
    timed(async () => {
      const { error } = await supabase.from('triage_cases').select('id', { head: true, count: 'exact' }).limit(1);
      if (error) throw error;
    }),
  ]);
  const ids = new Set((g.v?.data ?? []).map(m => m.id));
  return NextResponse.json({
    groq: { ok: g.ok, latency_ms: g.ms },
    supabase: { ok: s.ok, latency_ms: s.ms },
    models: Object.fromEntries(Object.entries(MODELS).map(([k, id]) => [k, { id, available: g.ok ? ids.has(id) : null }])),
    at: new Date().toISOString(),
  });
}
