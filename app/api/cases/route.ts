import { NextResponse } from 'next/server';
import { supabase } from '@/lib/server/clients';
import { roleFromRequest } from '@/lib/server/auth';
import type { ExtractedSummary } from '@/lib/triage/types';


// Clinician queue: highest urgency first, then longest waiting.
export async function GET(req: Request) {
  const role = roleFromRequest(req);
  if (!role) return NextResponse.json({ success: false, error: 'Clinician sign-in required.' }, { status: 401 });

  const status = new URL(req.url).searchParams.get('status');
  let q = supabase.from('triage_cases').select('*').order('esi_level', { ascending: true }).order('created_at', { ascending: true }).limit(200);
  if (status && status !== 'all') q = q.eq('status', status);

  const { data, error } = await q;
  if (error) {
    console.error('[cases] list failed', error);
    return NextResponse.json({ success: false, error: 'Could not load the case queue.' }, { status: 502 });
  }
  const cases = (data ?? []).map(c => {
    const { withdraw_token_hash: _h, ...summary } = (c.extracted_summary ?? {}) as ExtractedSummary;
    void _h;
    return { ...c, extracted_summary: summary };
  });
  return NextResponse.json({ success: true, role, cases });
}
