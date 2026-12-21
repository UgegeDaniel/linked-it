import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Student } from '@linkedit/store';
import { emailKey, PARENT_LINK_DAYS } from './parent-link.js';

// Links in the scheduled emails. Each is a payload and an HMAC of it under the session secret, with its
// own purpose so one kind of link can never be used as another (the parent's change link included).

const DAY_MS = 24 * 60 * 60 * 1000;
const b64 = (s: string) => Buffer.from(s).toString('base64url');

function seal(secret: string, purpose: string, payload: string): string {
  return `${b64(payload)}.${createHmac('sha256', secret).update(`${purpose}:${payload}`).digest('base64url')}`;
}

/** The payload, if the token is genuine for this purpose. */
function open(secret: string, purpose: string, token: string): string | null {
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const payload = Buffer.from(encoded, 'base64url').toString();
  const expected = Buffer.from(createHmac('sha256', secret).update(`${purpose}:${payload}`).digest('base64url'));
  const given = Buffer.from(sig);
  return expected.length === given.length && timingSafeEqual(expected, given) ? payload : null;
}

/** "See full progress" in the Saturday report: like the parent's change link, it names the student and the parent's email, and lasts 8 days. */
export function reportLinkToken(secret: string, studentId: string, parentEmail: string, issuedAt: Date): string {
  return seal(secret, 'report-link', `${studentId}.${emailKey(secret, parentEmail)}.${issuedAt.getTime() + PARENT_LINK_DAYS * DAY_MS}`);
}

export function readReportLink(
  secret: string,
  token: string,
  now: Date,
  studentOf: (id: string) => Student | undefined,
): { student: Student } | 'invalid' | 'expired' {
  const payload = open(secret, 'report-link', token);
  const [studentId, key, expires] = payload?.split('.') ?? [];
  if (!studentId || !key || !expires) return 'invalid';
  if (now.getTime() > Number(expires)) return 'expired';
  const student = studentOf(studentId);
  if (!student?.parentEmail || emailKey(secret, student.parentEmail) !== key) return 'invalid';
  return { student };
}

export type StopKind = 'report' | 'morning' | 'evening';
const STOP_KINDS: readonly StopKind[] = ['report', 'morning', 'evening'];

/** "Stop these emails": never expires. For the report it carries the parent's email key, so it stops the report for that parent only. */
export function stopToken(secret: string, kind: StopKind, userId: string, parentEmail?: string): string {
  return seal(secret, 'email-stop', `${kind}.${userId}.${parentEmail ? emailKey(secret, parentEmail) : ''}`);
}

export function readStopToken(secret: string, token: string): { kind: StopKind; userId: string; emailKey: string | null } | null {
  const payload = open(secret, 'email-stop', token);
  const [kind, userId, key] = payload?.split('.') ?? [];
  if (!kind || !userId || !STOP_KINDS.includes(kind as StopKind)) return null;
  return { kind: kind as StopKind, userId, emailKey: key || null };
}
