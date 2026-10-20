import 'server-only';
import { createHash, randomBytes, timingSafeEqual } from 'crypto';

export type Role = 'triage_nurse' | 'physician';

// Demo-grade role-based access: access codes come from env (defaults documented in README).
const CODES: Record<Role, string> = {
  triage_nurse: process.env.NURSE_ACCESS_CODE || 'nurse-demo',
  physician: process.env.PHYSICIAN_ACCESS_CODE || 'doctor-demo',
};

function safeEq(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function roleFromRequest(req: Request): Role | null {
  const role = req.headers.get('x-careflow-role') as Role | null;
  const code = req.headers.get('x-careflow-code') || '';
  if (!role || !(role in CODES)) return null;
  return safeEq(code, CODES[role]) ? role : null;
}

export const PERMISSIONS: Record<Role, { finalize: boolean; delete: boolean; editDraft: boolean }> = {
  triage_nurse: { finalize: false, delete: false, editDraft: true },
  physician: { finalize: true, delete: true, editDraft: true },
};

export const newToken = () => randomBytes(18).toString('base64url');
export const hashToken = (t: string) => createHash('sha256').update(t).digest('hex');
export const tokenMatches = (token: string | null, hash?: string) => !!token && !!hash && safeEq(hashToken(token), hash);
