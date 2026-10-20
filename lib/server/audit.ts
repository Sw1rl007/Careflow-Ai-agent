import 'server-only';
import type { AuditEvent } from '@/lib/triage/types';
import { supabase } from './clients';

export const auditEvent = (actor: string, action: string, detail?: string): AuditEvent => ({ at: new Date().toISOString(), actor, action, detail });

// The case's own audit trail (inside extracted_summary) is the source of truth; this mirrors
// events into the `audit_logs` table when it exists (see supabase/schema.sql). Never blocks the request.
export async function mirrorAudit(caseId: string | null, events: AuditEvent[]) {
  try {
    const { error } = await supabase.from('audit_logs').insert(events.map(e => ({ case_id: caseId, action: e.action, details: e.detail ?? null, performed_by: e.actor, role: e.actor.startsWith("ai:") ? "ai" : e.actor, timestamp: e.at })));
    if (error) console.warn('[audit] mirror skipped:', error.message);
  } catch (e) {
    console.warn('[audit] mirror failed', e);
  }
}
