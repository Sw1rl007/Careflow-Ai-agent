import { NextResponse } from 'next/server';
import { supabase } from '@/lib/server/clients';
import { PERMISSIONS, roleFromRequest, tokenMatches } from '@/lib/server/auth';
import { auditEvent, mirrorAudit } from '@/lib/server/audit';
import { clampEsi } from '@/lib/triage/sanitize';
import { ESI_LABELS, type ExtractedSummary, type Review } from '@/lib/triage/types';


const fail = (status: number, error: string) => NextResponse.json({ success: false, error }, { status });

async function load(id: string) {
  const { data, error } = await supabase.from('triage_cases').select('*').eq('id', id).maybeSingle();
  if (error) throw error;
  return data;
}

function publicCase(c: Record<string, unknown>, patientView: boolean) {
  const { withdraw_token_hash: _h, draft_note, ai_meta, ...rest } = (c.extracted_summary ?? {}) as ExtractedSummary;
  void _h;
  // Patients see their status and questions, not internal clinician notes or model telemetry.
  const summary = patientView ? rest : { ...rest, draft_note, ai_meta };
  return { ...c, clinician_notes: patientView ? null : c.clinician_notes, extracted_summary: summary };
}

export async function GET(req: Request, ctx: RouteContext<'/api/cases/[id]'>) {
  const { id } = await ctx.params;
  try {
    const c = await load(id);
    if (!c) return fail(404, 'Case not found.');
    const role = roleFromRequest(req);
    const isPatient = !role && tokenMatches(req.headers.get('x-withdraw-token'), (c.extracted_summary as ExtractedSummary)?.withdraw_token_hash);
    if (!role && !isPatient) return fail(401, 'Not authorised to view this case.');
    return NextResponse.json({ success: true, case: publicCase(c, !role) });
  } catch (e) {
    console.error('[case] get failed', e);
    return fail(502, 'Could not load case.');
  }
}

// Human review: nurses can edit the draft; only physicians can approve / override (finalise).
export async function PATCH(req: Request, ctx: RouteContext<'/api/cases/[id]'>) {
  const { id } = await ctx.params;
  const role = roleFromRequest(req);
  if (!role) return fail(401, 'Clinician sign-in required.');

  let body: { action?: string; note?: string; final_esi?: unknown; override_reason?: string };
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Invalid JSON body.');
  }
  const action = body.action ?? '';
  const note = typeof body.note === 'string' ? body.note.trim().slice(0, 5000) : '';
  if (!['save_draft', 'approve', 'override'].includes(action)) return fail(400, 'Unknown action.');
  if (action !== 'save_draft' && !PERMISSIONS[role].finalize) return fail(403, 'Only a physician can finalise a triage note.');
  if (!note) return fail(400, 'The triage note cannot be empty.');

  try {
    const c = await load(id);
    if (!c) return fail(404, 'Case not found.');
    const summary = c.extracted_summary as ExtractedSummary;
    const audit = [...(summary.audit ?? [])];
    const update: Record<string, unknown> = { clinician_notes: note };
    const esi = c.esi_level as number;

    if (action === 'save_draft') {
      audit.push(auditEvent(role, 'note_edited', `${note.length} chars`));
    } else {
      const finalEsi = clampEsi(body.final_esi) ?? esi;
      const reason = (body.override_reason ?? '').trim().slice(0, 500);
      const overridden = action === 'override' || finalEsi !== esi;
      if (overridden && reason.length < 5) return fail(400, 'Please give a reason for overriding the AI triage level.');
      const review: Review = {
        final_note: note,
        final_esi: finalEsi,
        decision: overridden ? 'overridden' : 'approved',
        override_reason: overridden ? reason : undefined,
        reviewer_role: role,
        reviewed_at: new Date().toISOString(),
      };
      audit.push(auditEvent(role, overridden ? 'triage_overridden' : 'triage_approved', overridden ? `ESI ${esi} → ${finalEsi}: ${reason}` : `ESI ${finalEsi} confirmed`));
      summary.review = review;
      Object.assign(update, { status: review.decision, esi_level: finalEsi, urgency_status: ESI_LABELS[finalEsi] });
    }
    summary.audit = audit;
    update.extracted_summary = summary;

    const { data, error } = await supabase.from('triage_cases').update(update).eq('id', id).select().single();
    if (error) throw error;
    void mirrorAudit(id, audit.slice(-1));
    return NextResponse.json({ success: true, case: publicCase(data, false) });
  } catch (e) {
    console.error('[case] patch failed', e);
    return fail(502, 'Could not save the review. Please retry.');
  }
}

// DPDP right to erasure: the patient (via their withdrawal token) or a physician can delete the record.
export async function DELETE(req: Request, ctx: RouteContext<'/api/cases/[id]'>) {
  const { id } = await ctx.params;
  try {
    const c = await load(id);
    if (!c) return fail(404, 'Case not found or already deleted.');
    const role = roleFromRequest(req);
    const isPatient = tokenMatches(req.headers.get('x-withdraw-token'), (c.extracted_summary as ExtractedSummary)?.withdraw_token_hash);
    if (!isPatient && !(role && PERMISSIONS[role].delete)) return fail(403, 'Not authorised to delete this case.');

    const { data: deleted, error } = await supabase.from('triage_cases').delete().eq('id', id).select('id');
    if (error) throw error;
    if (!deleted?.length) return fail(502, 'Delete was blocked by database policy. See supabase/schema.sql.');
    // The audit log keeps only the fact of deletion — no personal data.
    void mirrorAudit(null, [auditEvent(isPatient ? 'patient' : (role as string), isPatient ? 'consent_withdrawn_data_deleted' : 'case_deleted', `case ${id}`)]);
    return NextResponse.json({ success: true });
  } catch (e) {
    console.error('[case] delete failed', e);
    return fail(502, 'Could not delete the case. Please retry.');
  }
}
