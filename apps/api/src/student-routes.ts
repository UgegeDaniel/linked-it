import { checkStudentChoice, examName, examSubject, localDateKey, needsParentApproval, STUDENT_QUESTIONS_PER_DAY } from '@linkedit/core';
import { THEME_IDS, THEME_MODES, type Store, type Student, type User } from '@linkedit/store';
import { createHmac } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { deleteAccount } from './accounts.js';
import type { Config } from './config.js';
import { approvedEmail, consentEmail, consentExpiresAt, consentToken, newNonce, readConsentToken } from './consent.js';
import type { Mailer } from './mailer.js';

type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

/**
 * Approval emails go from the app's own Gmail to an address the student types, so they are limited:
 * one a minute per student, and in any 24 hours 3 to one address, 10 from one Google account (which
 * survives deleting the account) and 300 in all (Gmail allows about 500 a day).
 */
const MAX_SENDS = 10;
const RESEND_GAP_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PER_ADDRESS = 3;
const PER_ACCOUNT = 10;
const PER_DAY = 300;

// Names go into emails: letters, spaces, apostrophes and hyphens only, so no links or markup.
const name = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .regex(/^[\p{L}\p{M}][\p{L}\p{M} '’-]*$/u, 'Letters only');
const email = z.string().trim().toLowerCase().email().max(254);
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Not a phone number');

const parentBody = z.object({
  name: name(80),
  email,
  phone: phone.optional().or(z.literal('').transform(() => undefined)),
});

const detailsBody = z.object({
  country: z.string().max(60),
  region: z.string().max(60).nullable(),
  classId: z.string().max(40),
  examIds: z.array(z.string().max(40)).min(1).max(5),
  subjectIds: z.array(z.string()).min(1).max(20),
  firstName: name(40),
  parent: parentBody.nullable(),
  timeZone: z.string().refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }),
  theme: z.enum(THEME_IDS).optional(),
  mode: z.enum(THEME_MODES).optional(),
});

const isStudentAge = (u: User) => u.ageBand === 'student';

export function registerStudentRoutes(app: FastifyInstance, store: Store, config: Config, mailer: Mailer | null, requireUser: RequireUser) {
  const studentOf = (userId: string) => store.students.rows.find((s) => s.userId === userId);
  const subjectsOf = (userId: string) => store.settings.rows.find((s) => s.userId === userId)?.subjectIds ?? [];

  /** A keyed hash, so the log can match an address or account without keeping it. */
  const logKey = (kind: 'address' | 'account', value: string) =>
    createHmac('sha256', config.SESSION_SECRET).update(`email-log:${kind}:${value.trim().toLowerCase()}`).digest('base64url').slice(0, 32);
  const sentSince = (kind: 'sent-to' | 'sent-by', key: string | null, since: number) =>
    store.emailLog.rows.filter((e) => e.kind === kind && (key === null || e.key === key) && e.at.getTime() > since).length;
  /** True when this address's owner said "This isn't my child": they are never asked again. */
  const declined = (address: string) => store.emailLog.rows.some((e) => e.kind === 'declined' && e.key === logKey('address', address));
  /** Students with an email on its way, so two quick taps can't send two. */
  const sending = new Set<string>();

  /** A signed-in 13 to 20 year old who hasn't finished sign-up. */
  async function requireSigningUpStudent(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (user.onboardedAt) {
      reply.code(409).send({ error: 'already_onboarded' });
      return null;
    }
    if (!isStudentAge(user)) {
      reply.code(403).send({ error: 'not_a_student' });
      return null;
    }
    return user;
  }

  type Parent = { name: string; email: string; phone?: string };

  /**
   * Sends a fresh approval email, to `parent` if given (which replaces the student's parent only once
   * it has gone), and the earlier link stops working. Every limit is checked before anything changes.
   */
  async function sendConsent(user: User, student: Student, parent?: Parent): Promise<'sent' | 'email_unavailable' | 'email_failed' | 'too_many_emails'> {
    if (!mailer) return 'email_unavailable';
    const to = parent?.email ?? student.parentEmail;
    if (!to) return 'email_failed';
    const now = Date.now();
    const toKey = logKey('address', to);
    const byKey = logKey('account', user.googleId);
    if (
      sending.has(user.id) ||
      student.consentSends >= MAX_SENDS ||
      (student.consentSentAt && now - student.consentSentAt.getTime() < RESEND_GAP_MS) ||
      sentSince('sent-to', toKey, now - DAY_MS) >= PER_ADDRESS ||
      sentSince('sent-by', byKey, now - DAY_MS) >= PER_ACCOUNT ||
      sentSince('sent-to', null, now - DAY_MS) >= PER_DAY
    )
      return 'too_many_emails';
    sending.add(user.id);
    try {
      const draft = parent ? { ...student, parentName: parent.name, parentEmail: parent.email, parentPhone: parent.phone ?? null } : student;
      const nonce = newNonce();
      const sentAt = new Date(now);
      const link = `${config.APP_URL}/consent/${consentToken(config.SESSION_SECRET, user.id, nonce, sentAt)}`;
      try {
        await mailer.send(consentEmail(user, draft, subjectsOf(user.id), link));
      } catch (err) {
        app.log.error(`Approval email failed: ${(err as Error).message}`);
        return 'email_failed';
      }
      Object.assign(student, { parentName: draft.parentName, parentEmail: draft.parentEmail, parentPhone: draft.parentPhone });
      student.consentNonce = nonce;
      student.consentSentAt = sentAt;
      student.consentSends += 1;
      store.students.save(student);
      // Old log rows are only needed for a day; drop them as new ones arrive.
      if (store.emailLog.rows.some((e) => e.kind !== 'declined' && e.at.getTime() < now - 2 * DAY_MS)) {
        store.emailLog.remove((e) => e.kind !== 'declined' && e.at.getTime() < now - 2 * DAY_MS);
      }
      store.emailLog.insertMany([
        { kind: 'sent-to', key: toKey, at: sentAt },
        { kind: 'sent-by', key: byKey, at: sentAt },
      ]);
      return 'sent';
    } finally {
      sending.delete(user.id);
    }
  }

  const SEND_ERRORS = {
    email_unavailable: 503,
    email_failed: 502,
    too_many_emails: 429,
  } as const;

  /** What the waiting screen (S5) shows: never the link itself. */
  function summary(user: User, student: Student) {
    const preview = consentEmail(user, student, subjectsOf(user.id), null);
    return {
      firstName: student.firstName,
      country: student.country,
      region: student.region,
      classId: student.classId,
      examIds: student.examIds,
      subjectIds: subjectsOf(user.id),
      parent: student.parentName
        ? {
            name: student.parentName,
            email: student.parentEmail,
            phone: student.parentPhone,
          }
        : null,
      consentNeeded: student.consentNeeded,
      sentAt: student.consentSentAt?.toISOString() ?? null,
      expiresAt: consentExpiresAt(student)?.toISOString() ?? null,
      approved: student.approvedAt !== null,
      emailPreview: student.parentEmail ? { to: preview.to, subject: preview.subject, text: preview.text } : null,
    };
  }

  // --- S2 to S5: the student's own sign-up ---

  app.get('/api/student', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const student = studentOf(user.id);
    return { student: student ? summary(user, student) : null };
  });

  app.post('/api/student/details', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireSigningUpStudent(req, reply);
    if (!user) return;
    const body = detailsBody.parse(req.body);
    const subjectIds = [...new Set(body.subjectIds)];
    const problem = checkStudentChoice({ country: body.country, region: body.region, classId: body.classId, examIds: body.examIds, subjectIds });
    if (problem) return reply.code(400).send({ error: problem });
    // Under 18 on the student's own calendar day; without a date of birth, ask the parent to be safe.
    const today = new Date(`${localDateKey(new Date(), body.timeZone)}T00:00:00Z`);
    const consentNeeded = user.dateOfBirth ? needsParentApproval(new Date(`${user.dateOfBirth}T00:00:00Z`), today) : true;
    if (consentNeeded && !body.parent) return reply.code(400).send({ error: 'parent_required' });
    if (body.parent && body.parent.email === user.email.toLowerCase()) return reply.code(400).send({ error: 'parent_email_is_yours' });
    if (body.parent && declined(body.parent.email)) return reply.code(400).send({ error: 'parent_declined' });
    // Once a parent has been asked, changes go through the waiting screen (resend, or start again).
    const existing = studentOf(user.id);
    if (existing?.consentSentAt) return reply.code(409).send({ error: 'awaiting_approval' });

    // Subjects and the daily test go in the learner's settings, as for adults.
    const settings = store.settings.rows.find((s) => s.userId === user.id);
    const values = {
      subjectIds,
      questionsPerDay: STUDENT_QUESTIONS_PER_DAY,
      morningReminder: true,
      eveningNudge: true,
      timeZone: body.timeZone,
    };
    if (settings) {
      Object.assign(settings, values);
      store.settings.save(settings);
    } else
      store.settings.insert({
        userId: user.id,
        ...values,
        theme: body.theme ?? 'ember',
        mode: body.mode ?? 'light',
        focusSubjectIds: [],
        testDays: 'every',
      });

    let student = existing;
    const fields = {
      firstName: body.firstName,
      country: body.country,
      region: body.region,
      classId: body.classId,
      examIds: body.examIds,
      parentName: body.parent?.name ?? null,
      parentEmail: body.parent?.email ?? null,
      parentPhone: body.parent?.phone ?? null,
      consentNeeded,
    };
    if (student) {
      Object.assign(student, fields);
      store.students.save(student);
    } else {
      student = {
        userId: user.id,
        ...fields,
        consentNonce: null,
        consentSentAt: null,
        consentSends: 0,
        approvedAt: null,
        createdAt: new Date(),
        tutorId: null,
      };
      store.students.insert(student);
    }

    if (!consentNeeded) {
      // 18 to 20: no approval needed; the account opens now.
      student.approvedAt = new Date();
      store.students.save(student);
      user.onboardedAt = new Date();
      store.users.save(user);
      return { status: 'open' };
    }
    // Under 18: email the parent.
    const sent = await sendConsent(user, student);
    if (sent !== 'sent') return reply.code(SEND_ERRORS[sent]).send({ error: sent, student: summary(user, student) });
    return { status: 'waiting', student: summary(user, student) };
  });

  /** "Change the parent's email" and "Send it again" on the waiting screen. */
  app.post('/api/student/resend', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireSigningUpStudent(req, reply);
    if (!user) return;
    const student = studentOf(user.id);
    if (!student?.consentNeeded) return reply.code(409).send({ error: 'no_approval_needed' });
    const body = z.object({ parent: parentBody.optional() }).parse(req.body ?? {});
    if (body.parent?.email === user.email.toLowerCase()) return reply.code(400).send({ error: 'parent_email_is_yours' });
    if (body.parent && declined(body.parent.email)) return reply.code(400).send({ error: 'parent_declined' });
    const sent = await sendConsent(user, student, body.parent);
    if (sent !== 'sent') return reply.code(SEND_ERRORS[sent]).send({ error: sent, student: summary(user, student) });
    return { student: summary(user, student) };
  });

  /** "I entered the wrong date of birth": withdraws the request, so the age can be checked again. */
  app.post('/api/student/restart', async (req, reply) => {
    const user = await requireSigningUpStudent(req, reply);
    if (!user) return;
    const student = studentOf(user.id);
    if (student) {
      student.consentNonce = null;
      student.consentSentAt = null;
      store.students.save(student);
    }
    return { ok: true };
  });

  // --- P1: the parent's approval page. No sign-in: the signed link is the permission. ---

  function fromToken(token: string): { user: User; student: Student } | 'invalid' | 'expired' {
    const check = readConsentToken(config.SESSION_SECRET, token, new Date());
    if (!check.ok) return check.reason;
    const student = studentOf(check.userId);
    const user = store.users.rows.find((u) => u.id === check.userId);
    if (!student || !user || student.consentNonce !== check.nonce) return 'invalid';
    return { user, student };
  }

  const tokenParams = z.object({ token: z.string().min(10).max(400) });
  const consentLimit = {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  };

  app.get('/api/consent/:token', consentLimit, async (req, reply) => {
    const found = fromToken(tokenParams.parse(req.params).token);
    if (found === 'invalid') return reply.code(404).send({ error: 'invalid' });
    if (found === 'expired') return reply.code(410).send({ error: 'expired' });
    const { user, student } = found;
    return {
      status: 'pending',
      firstName: student.firstName,
      dateOfBirth: user.dateOfBirth,
      parentName: student.parentName,
      exams: student.examIds.map(examName),
      subjects: subjectsOf(user.id).map((id) => examSubject(id)?.name ?? id),
      questionsPerDay: STUDENT_QUESTIONS_PER_DAY,
    };
  });

  app.post('/api/consent/:token', consentLimit, async (req, reply) => {
    const found = fromToken(tokenParams.parse(req.params).token);
    if (found === 'invalid') return reply.code(404).send({ error: 'invalid' });
    if (found === 'expired') return reply.code(410).send({ error: 'expired' });
    const { decision } = z.object({ decision: z.enum(['approve', 'reject']) }).parse(req.body);
    const { user, student } = found;
    if (decision === 'reject') {
      // "This isn't my child": the request and everything entered for it go, and this address is
      // never asked again (only a keyed hash of it is kept).
      if (student.parentEmail) store.emailLog.insert({ kind: 'declined', key: logKey('address', student.parentEmail), at: new Date() });
      deleteAccount(store, user.id);
      return { status: 'rejected' };
    }
    if (!student.approvedAt) {
      student.approvedAt = new Date();
      // The link has done its job: it stops working, so it can't show the child's details later.
      student.consentNonce = null;
      store.students.save(student);
      user.onboardedAt = new Date();
      store.users.save(user);
      // Best effort: the account is open whether or not this email arrives.
      if (mailer) void mailer.send(approvedEmail(user, student, config.APP_URL)).catch((err: Error) => app.log.error(`Approved email failed: ${err.message}`));
    }
    return { status: 'approved' };
  });
}
