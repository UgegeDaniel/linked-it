import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Student } from '@linkedit/store';
import { button, escape, page } from './consent.js';
import type { Email } from './mailer.js';

// The parent's change link (P3): no sign-in, the signed link is the permission. It names the student
// and a keyed hash of the parent's email, so it stops working if the student's parent changes, and it
// lasts 8 days: long enough to reach the next Saturday email, which brings a fresh one.

export const PARENT_LINK_DAYS = 8;
const DAY_MS = 24 * 60 * 60 * 1000;

const b64 = (s: string) => Buffer.from(s).toString('base64url');
const sign = (secret: string, payload: string) => createHmac('sha256', secret).update(`parent-change:${payload}`).digest('base64url');
/** A keyed hash of an email address: links name the parent without carrying the address. */
export const emailKey = (secret: string, email: string) =>
  createHmac('sha256', secret).update(`parent-email:${email.trim().toLowerCase()}`).digest('base64url').slice(0, 16);

export function parentLinkToken(secret: string, studentId: string, parentEmail: string, issuedAt: Date): string {
  const payload = `${studentId}.${emailKey(secret, parentEmail)}.${issuedAt.getTime() + PARENT_LINK_DAYS * DAY_MS}`;
  return `${b64(payload)}.${sign(secret, payload)}`;
}

/** The student the link is for, if it is genuine, in date, and their parent is still the one it was sent to. */
export function readParentLink(
  secret: string,
  token: string,
  now: Date,
  studentOf: (id: string) => Student | undefined,
): { student: Student } | 'invalid' | 'expired' {
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return 'invalid';
  const payload = Buffer.from(encoded, 'base64url').toString();
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return 'invalid';
  const [studentId, key, expires] = payload.split('.');
  if (!studentId || !key || !expires) return 'invalid';
  if (now.getTime() > Number(expires)) return 'expired';
  const student = studentOf(studentId);
  if (!student?.parentEmail || emailKey(secret, student.parentEmail) !== key) return 'invalid';
  return { student };
}

/** To the parent when their child adds a tutor (S10), with the link to change the daily test. */
export function tutorAddedEmail(student: Student, tutor: string, link: string): Email {
  const first = student.firstName;
  const parent = (student.parentName ?? '').trim().split(/\s+/)[0] || 'there';
  const lines = [
    `${first} added ${tutor} as their tutor on linkedIt.`,
    `${tutor} can now see ${first}’s test scores and the topics ${first} finds hard, change the number of questions and the subject mix, and answer ${first}’s requests for changes.`,
    `You can change ${first}’s daily test yourself at any time from the link below. Your change applies from ${first}’s next test, and your choice stands over the tutor’s for 7 days.`,
  ];
  return {
    to: student.parentEmail ?? '',
    subject: `${first} added a tutor on linkedIt`,
    text: [
      `Hello ${parent},`,
      '',
      ...lines.flatMap((l) => [l, '']),
      `Change ${first}’s daily test: ${link}`,
      `The link works for ${PARENT_LINK_DAYS} days.`,
    ].join('\n'),
    html: page(`<p style="margin:0 0 12px">Hello ${escape(parent)},</p>
${lines.map((l) => `<p style="margin:0 0 12px">${escape(l)}</p>`).join('\n')}
<p style="margin:0 0 12px">${button(link, `Change ${first}’s daily test`, true)}</p>
<p style="margin:0;color:#5C6B6E;font-size:13px">The link works for ${PARENT_LINK_DAYS} days.</p>`),
  };
}

/** To the tutor when a parent changes their student's test (P3). */
export function parentChangedEmail(to: string, tutor: string, student: Student, summary: string, note: string, appUrl: string): Email {
  const first = student.firstName;
  const parent = student.parentName ?? `${first}’s parent`;
  const lines = [`${parent} changed ${first}’s daily test to ${summary}. It applies from ${first}’s next test.`, ...(note ? [`Their note: “${note}”`] : [])];
  return {
    to,
    subject: `${parent} changed ${first}’s daily test`,
    text: [`Hello ${tutor},`, '', ...lines.flatMap((l) => [l, '']), `The parent’s choice stands for 7 days. Open linkedIt: ${appUrl}/students`].join('\n'),
    html: page(`<p style="margin:0 0 12px">Hello ${escape(tutor)},</p>
${lines.map((l) => `<p style="margin:0 0 12px">${escape(l)}</p>`).join('\n')}
<p style="margin:0 0 12px;color:#5C6B6E;font-size:13.5px">The parent’s choice stands for 7 days.</p>
<p style="margin:0">${button(`${appUrl}/students`, 'Open linkedIt', true)}</p>`),
  };
}
