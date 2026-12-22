import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { examName, examSubject, STUDENT_QUESTIONS_PER_DAY, type Palette } from '@linkedit/core';
import type { Student, User } from '@linkedit/store';
import type { Email } from './mailer.js';

// The parent's approval link (P1): signed with the server's secret, valid for 7 days, and only the
// latest one works, because each email carries a fresh nonce that is kept on the student's row.

export const CONSENT_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (secret: string, payload: string) => createHmac('sha256', secret).update(`consent:${payload}`).digest('base64url');

export function newNonce(): string {
  return randomBytes(12).toString('base64url');
}

export function consentToken(secret: string, userId: string, nonce: string, sentAt: Date): string {
  const payload = `${userId}.${nonce}.${sentAt.getTime() + CONSENT_DAYS * DAY_MS}`;
  return `${b64(payload)}.${sign(secret, payload)}`;
}

export type TokenCheck = { ok: true; userId: string; nonce: string } | { ok: false; reason: 'invalid' | 'expired' };

/** Checks the signature and the date; the caller still checks the nonce against the student's row. */
export function readConsentToken(secret: string, token: string, now: Date): TokenCheck {
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return { ok: false, reason: 'invalid' };
  const payload = Buffer.from(encoded, 'base64url').toString();
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: 'invalid' };
  const [userId, nonce, expires] = payload.split('.');
  if (!userId || !nonce || !expires) return { ok: false, reason: 'invalid' };
  if (now.getTime() > Number(expires)) return { ok: false, reason: 'expired' };
  return { ok: true, userId, nonce };
}

export function consentExpiresAt(student: Student): Date | null {
  return student.consentSentAt ? new Date(student.consentSentAt.getTime() + CONSENT_DAYS * DAY_MS) : null;
}

// --- Emails ---

export const escape = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** "WAEC and JAMB": the exams' short names. */
export function examList(ids: string[]): string {
  const names = ids.map((id) => examName(id).replace(/\s*\(.*\)$/, ''));
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : (names[0] ?? '');
}

const longDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** The colours the approval and tutor emails have always used, whatever the learner's theme. */
const FIXED = { bg: '#F5F1EA', surface: '#FFFFFF', border: '#E6DED2', text: '#0A0F14', primary: '#0F3D3E', onPrimary: '#FFFFFF', accent: '#C6601F', onAccent: '#fff' } as Palette;

const firstWord = (s: string) => s.trim().split(/\s+/)[0] ?? s;

/** A button-like link. With a palette it takes the learner's theme; without one, the fixed colours the older emails use. */
export function button(href: string | null, label: string, primary: boolean, palette?: Palette): string {
  const p = palette ?? FIXED;
  const style = primary
    ? `background:${p.primary};color:${p.onPrimary};border:2px solid ${p.primary}`
    : `background:${p.surface};color:${p.primary};border:2px solid ${p.border}`;
  const inner = `<span style="display:inline-block;padding:12px 18px;border-radius:12px;font-weight:800;text-decoration:none;${style}">${escape(label)}</span>`;
  return href ? `<a href="${escape(href)}" style="text-decoration:none">${inner}</a>` : inner;
}

export function page(body: string, palette?: Palette): string {
  const p = palette ?? FIXED;
  return `<!doctype html><html><body style="margin:0;background:${p.bg};font-family:Manrope,Segoe UI,Arial,sans-serif;color:${p.text}">
<div style="max-width:520px;margin:0 auto;padding:24px 20px">
<div style="font-weight:800;font-size:18px;margin-bottom:16px"><span style="display:inline-block;width:28px;height:28px;border-radius:8px;background:${p.accent};color:${palette ? p.onAccent : '#fff'};text-align:center;line-height:28px;margin-right:8px">L</span>linkedIt</div>
<div style="background:${p.surface};border:1px solid ${p.border};border-radius:16px;padding:20px;font-size:15px;line-height:1.55">${body}</div>
</div></body></html>`;
}

/**
 * The approval email to the parent (PConsent). `link` is null for the copy the student may see, so
 * they can read what their parent got without being able to approve it themselves.
 */
export function consentEmail(user: User, student: Student, subjectIds: string[], link: string | null): Email {
  const first = student.firstName;
  const parent = firstWord(student.parentName ?? '');
  const subjects = subjectIds.map((id) => examSubject(id)?.shortName ?? id).join(', ');
  const born = user.dateOfBirth ? ` (born ${longDate(user.dateOfBirth)})` : '';
  const gets = [`A daily practice test: ${STUDENT_QUESTIONS_PER_DAY} questions in 1 hour`, `Subjects: ${subjects}`, 'A progress email to you every Saturday'];
  const keep = `We keep ${first}’s name, email, date of birth, exams, subjects and test answers, and your name, email and phone for the Saturday report. No adverts, no public profile, no posting to social media. To close ${first}’s account at any time, reply to this email.`;
  const intro = `${first}${born} has asked to join linkedIt and named you as parent or guardian. Because ${first} is under 18, we need your approval first.`;
  const subject = `${first} wants to practise for ${examList(student.examIds)} on linkedIt`;
  const linkLine = link ?? '[the approval link, sent only to your parent]';
  return {
    to: student.parentEmail ?? '',
    subject,
    text: [
      `Hello ${parent},`,
      '',
      intro,
      '',
      `If you approve, ${first} gets:`,
      ...gets.map((g) => `- ${g}`),
      '',
      keep,
      '',
      `Approve ${first}’s account, or tell us this isn’t your child, here: ${linkLine}`,
      `The link works for ${CONSENT_DAYS} days.`,
    ].join('\n'),
    html: page(`<p style="margin:0 0 12px">Hello ${escape(parent)},</p>
<p style="margin:0 0 12px">${escape(intro)}</p>
<p style="margin:0 0 6px;font-weight:800">If you approve, ${escape(first)} gets</p>
<ul style="margin:0 0 12px;padding-left:20px">${gets.map((g) => `<li>${escape(g)}</li>`).join('')}</ul>
<p style="margin:0 0 16px;color:#5C6B6E;font-size:13.5px">${escape(keep)}</p>
<p style="margin:0 0 10px">${button(link, `Approve ${first}’s account`, true)}</p>
<p style="margin:0 0 12px">${button(link ? `${link}?choice=reject` : null, 'This isn’t my child', false)}</p>
<p style="margin:0;color:#5C6B6E;font-size:13px">The link works for ${CONSENT_DAYS} days.</p>`),
  };
}

/** To the student once their parent approves. */
export function approvedEmail(user: User, student: Student, appUrl: string): Email {
  const parent = student.parentName ?? 'Your parent';
  const text = `Hello ${student.firstName},\n\n${parent} approved your linkedIt account. Open the app to get started: ${appUrl}/`;
  return {
    to: user.email,
    subject: 'Your linkedIt account is open',
    text,
    html: page(`<p style="margin:0 0 12px">Hello ${escape(student.firstName)},</p>
<p style="margin:0 0 16px">${escape(parent)} approved your linkedIt account.</p>
<p style="margin:0">${button(`${appUrl}/`, 'Open linkedIt', true)}</p>`),
  };
}
