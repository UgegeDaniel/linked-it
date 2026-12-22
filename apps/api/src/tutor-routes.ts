import {
  DAILY_SIZES,
  describeTestDays,
  EXAM_IDS,
  EXAMS_LIST,
  examShortName,
  examSubject,
  isTutorCode,
  localDateKey,
  MAX_FOCUS,
  normaliseTutorCode,
  oldEnoughToTutor,
} from '@linkedit/core';
import { THEME_IDS, THEME_MODES, type Store, type User } from '@linkedit/store';
import { createHmac } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Config } from './config.js';
import type { Mailer } from './mailer.js';
import { parentChangedEmail, parentLinkToken, readParentLink, tutorAddedEmail } from './parent-link.js';
import { passMarks, passMarksBody, ratingsOf, setPassMarks, studentResults, unknownSubjects } from './results-service.js';
import { emailSchedule, isUnder18, minTestDays, scheduleBody, setEmailSchedule, testDaysBody, withoutSetBy } from './schedule-service.js';
import {
  askForChange,
  cancelRequest,
  currentSetup,
  decideRequest,
  examsOf,
  hardTopics,
  isTutor,
  newTutorCode,
  ownStudent,
  parentChange,
  parentChoiceUntil,
  pendingRequest,
  requestsOf,
  requestView,
  studentsOf,
  testSubjects,
  TutorError,
  tutorChange,
  tutorName,
  tutorOf,
  tutorRow,
  weekOf,
  type TestSetup,
} from './tutor-service.js';

type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

// Names go into emails: letters, spaces, apostrophes, hyphens and full stops ("Mr. Bello").
const fullName = z
  .string()
  .trim()
  .min(3)
  .max(80)
  .regex(/^[\p{L}\p{M}][\p{L}\p{M} '’.-]*$/u, 'Letters only');
const phone = z
  .string()
  .trim()
  .regex(/^\+?[0-9 ()-]{7,20}$/, 'Not a phone number');
/** A short note: plain words only, so it can't carry links into an email. */
const note = z
  .string()
  .trim()
  .max(200)
  // Nor a bare domain ("example.com/x"), which mail apps turn into a link.
  .refine((s) => !/(https?:|www\.|<|>|[a-z0-9-]\.[a-z]{2,}\b)/i.test(s), 'No links')
  .default('');
const size = z
  .number()
  .int()
  .refine((n) => (DAILY_SIZES as readonly number[]).includes(n));
const focus = z.array(z.string().max(60)).max(MAX_FOCUS);
const change = z.object({ questionsPerDay: size, focusSubjectIds: focus, testDays: testDaysBody });
const idParams = z.object({ id: z.string().min(1).max(80) });
const tokenParams = z.object({ token: z.string().min(10).max(400) });

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const timeZone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
});

export function registerTutorRoutes(app: FastifyInstance, store: Store, config: Config, mailer: Mailer | null, requireUser: RequireUser) {
  async function requireTutor(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (!isTutor(user)) {
      reply.code(403).send({ error: 'not_a_tutor' });
      return null;
    }
    return user;
  }

  async function requireOpenStudent(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (user.ageBand !== 'student' || !user.onboardedAt || user.role === 'tutor') {
      reply.code(403).send({ error: 'not_a_student' });
      return null;
    }
    return user;
  }

  const studentRow = (id: string) => store.students.rows.find((s) => s.userId === id);
  const shortNames = (ids: string[]) => ids.map((id) => examSubject(id)?.shortName ?? id);

  /** "40 questions, 11 each from Maths and Chemistry, 6 from English…" for emails. */
  function describe(setup: TestSetup) {
    const parts = setup.split.map((s) => `${s.count} ${s.shortName}`).join(', ');
    return `${setup.questionsPerDay} questions a day (${parts})${setup.testDays === 'every' ? '' : `, on ${describeTestDays(setup.testDays)} only`}`;
  }

  /** Best effort: the change stands whether or not the email arrives. */
  function sendQuietly(email: Parameters<Mailer['send']>[0]) {
    if (mailer && email.to) void mailer.send(email).catch((err: Error) => app.log.error(`Email failed: ${err.message}`));
  }

  // --- T1: tutor sign-up ---

  app.post('/api/tutor/signup', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    if (user.onboardedAt || user.role === 'admin') return reply.code(409).send({ error: 'already_onboarded' });
    const body = z
      .object({
        dateOfBirth: isoDate,
        timeZone,
        fullName,
        phone: phone.optional().or(z.literal('').transform(() => undefined)),
        subjectIds: z.array(z.string()).min(1).max(20),
        examIds: z.array(z.string()).min(1).max(EXAM_IDS.length),
        theme: z.enum(THEME_IDS).optional(),
        mode: z.enum(THEME_MODES).optional(),
      })
      .parse(req.body);
    const subjectIds = [...new Set(body.subjectIds)];
    const examIds = [...new Set(body.examIds)];
    // New choices come from the active exams; retired ones stay readable on older tutors' rows.
    const active = (id: string) => EXAMS_LIST.some((e) => e.id === id && !e.retired);
    if (subjectIds.some((id) => !examSubject(id)) || examIds.some((id) => !active(id))) return reply.code(400).send({ error: 'unknown_subject' });
    const dob = new Date(`${body.dateOfBirth}T00:00:00Z`);
    const today = new Date(`${localDateKey(new Date(), body.timeZone)}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob > today) return reply.code(400).send({ error: 'invalid_date' });
    if (!oldEnoughToTutor(dob, today)) return reply.code(403).send({ error: 'too_young_to_tutor' });
    // A parent already asked to approve this account as a student's: it can't turn into a tutor's.
    const half = studentRow(user.id);
    if (half?.consentSentAt) return reply.code(409).send({ error: 'awaiting_approval' });
    if (half) store.students.remove((s) => s.userId === user.id);

    const now = new Date();
    store.tutors.insert({
      userId: user.id,
      fullName: body.fullName,
      phone: body.phone ?? null,
      subjectIds,
      examIds,
      code: newTutorCode(store),
      // Checking tutors' IDs isn't built yet: every tutor counts as verified.
      verifiedAt: now,
      createdAt: now,
    });
    const settings = store.settings.rows.find((s) => s.userId === user.id);
    if (settings) {
      settings.timeZone = body.timeZone;
      store.settings.save(settings);
    } else
      store.settings.insert({
        userId: user.id,
        questionsPerDay: 0,
        subjectIds: [],
        morningReminder: false,
        eveningNudge: false,
        timeZone: body.timeZone,
        theme: body.theme ?? 'ember',
        mode: body.mode ?? 'light',
        focusSubjectIds: [],
        testDays: 'every',
      });
    Object.assign(user, { role: 'tutor', ageBand: null, dateOfBirth: body.dateOfBirth, onboardedAt: now });
    store.users.save(user);
    return { ok: true };
  });

  // --- T2: the tutor's students ---

  app.get('/api/tutor/home', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const now = new Date();
    const tutor = tutorRow(store, user.id);
    const students = studentsOf(store, user);
    const pending = students.flatMap((s) => requestsOf(store, s.id).filter((r) => r.status === 'pending'));
    const ratings = ratingsOf(store, students.map((s) => s.id), now);
    return {
      name: tutor?.fullName ?? user.name,
      isDefault: user.role === 'admin',
      verified: tutor ? tutor.verifiedAt !== null : true,
      code: tutor?.code ?? null,
      pending: pending.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((r) => requestView(store, r)),
      students: students
        .map((s) => ({
          id: s.id,
          name: s.name,
          pictureUrl: s.pictureUrl,
          exams: examsOf(store, s.id),
          week: weekOf(store, s, now),
          request: pending.some((r) => r.studentId === s.id),
          rating: ratings.get(s.id) ?? null,
        }))
        .sort((a, b) => Number(b.request) - Number(a.request) || a.name.localeCompare(b.name)),
    };
  });

  app.get('/api/tutor/requests', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const mine = new Set(studentsOf(store, user).map((s) => s.id));
    const all = store.requests.rows.filter((r) => mine.has(r.studentId)).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    return {
      pending: all.filter((r) => r.status === 'pending').map((r) => requestView(store, r)),
      recent: all
        .filter((r) => r.status !== 'pending' && r.status !== 'cancelled')
        .slice(0, 20)
        .map((r) => requestView(store, r)),
    };
  });

  app.get('/api/tutor/requests/:id', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    const r = store.requests.rows.find((x) => x.id === id);
    if (!r) throw new TutorError('not_found', 404);
    ownStudent(store, user, r.studentId);
    return {
      request: requestView(store, r),
      now: currentSetup(store, r.studentId),
      subjects: testSubjects(store, r.studentId),
      parentChoiceUntil: parentChoiceUntil(store, r.studentId, new Date())?.toISOString() ?? null,
      minTestDays: minTestDays(store),
    };
  });

  app.post('/api/tutor/requests/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    const body = z
      .discriminatedUnion('decision', [z.object({ decision: z.literal('decline') }), change.extend({ decision: z.literal('approve') })])
      .parse(req.body);
    const r = decideRequest(store, user, id, body.decision === 'approve' ? { approve: true, change: body } : { approve: false }, new Date());
    return { request: requestView(store, r) };
  });

  app.get('/api/tutor/students/:id', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    const student = ownStudent(store, user, id);
    const now = new Date();
    const pending = pendingRequest(store, id);
    return {
      id,
      name: student.name,
      pictureUrl: student.pictureUrl,
      exams: examsOf(store, id),
      week: weekOf(store, student, now),
      test: currentSetup(store, id),
      subjects: testSubjects(store, id),
      hardTopics: hardTopics(store, id),
      request: pending ? requestView(store, pending) : null,
      parentChoiceUntil: parentChoiceUntil(store, id, now)?.toISOString() ?? null,
      minTestDays: minTestDays(store),
      emails: withoutSetBy(emailSchedule(store, id)),
      // Students of 18 or more set their own email times.
      emailsEditable: isUnder18(student, now),
      hasParent: Boolean(studentRow(id)?.parentEmail),
    };
  });

  app.get('/api/tutor/students/:id/results', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    ownStudent(store, user, id);
    const { range } = z.object({ range: z.enum(['30d', 'all']).default('30d') }).parse(req.query);
    return studentResults(store, id, new Date(), range);
  });

  app.get('/api/tutor/students/:id/pass-marks', async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    ownStudent(store, user, id);
    return passMarks(store, id);
  });

  app.put('/api/tutor/students/:id/pass-marks', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    ownStudent(store, user, id);
    const body = passMarksBody.parse(req.body);
    if (unknownSubjects(store, body).length) return reply.code(400).send({ error: 'unknown_subjects' });
    setPassMarks(store, id, body, user.id, new Date());
    return passMarks(store, id);
  });

  app.put('/api/tutor/students/:id/emails', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    const now = new Date();
    const student = ownStudent(store, user, id);
    if (!isUnder18(student, now)) return reply.code(403).send({ error: 'student_sets_own' });
    setEmailSchedule(store, id, scheduleBody.parse(req.body), user.id, now);
    return { emails: withoutSetBy(emailSchedule(store, id)) };
  });

  app.put('/api/tutor/students/:id/test', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireTutor(req, reply);
    if (!user) return;
    const { id } = idParams.parse(req.params);
    tutorChange(store, user, id, change.parse(req.body), new Date());
    return { test: currentSetup(store, id) };
  });

  // --- S9 and S10: the student's tutor and their requests ---

  function studentTutorView(student: User) {
    const now = new Date();
    const t = tutorOf(store, student.id);
    const latest = requestsOf(store, student.id)
      .filter((r) => r.status !== 'cancelled')
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return {
      tutor: {
        name: tutorName(t),
        isDefault: t.isDefault,
        verified: t.tutor ? t.tutor.verifiedAt !== null : true,
        subjects: t.tutor ? shortNames(t.tutor.subjectIds) : [],
      },
      test: currentSetup(store, student.id),
      subjects: testSubjects(store, student.id),
      // The pending request, or the latest answer from the past week.
      request:
        latest && (latest.status === 'pending' || now.getTime() - (latest.decidedAt ?? latest.createdAt).getTime() < 7 * 86_400_000)
          ? requestView(store, latest)
          : null,
      parentChoiceUntil: parentChoiceUntil(store, student.id, now)?.toISOString() ?? null,
    };
  }

  app.get('/api/student/tutor', async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    return studentTutorView(user);
  });

  /** A tutor by their code, to show before adding them. Limited: codes must not be guessable by trying. */
  const codeLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } };
  function byCode(typed: string) {
    const code = normaliseTutorCode(typed);
    if (!isTutorCode(code)) throw new TutorError('no_tutor', 404);
    const tutor = store.tutors.rows.find((t) => t.code === code);
    const user = tutor && store.users.rows.find((u) => u.id === tutor.userId && u.role === 'tutor');
    if (!tutor || !user) throw new TutorError('no_tutor', 404);
    return { tutor, user };
  }

  app.get('/api/tutors/:code', codeLimit, async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    const { tutor } = byCode(z.object({ code: z.string().max(20) }).parse(req.params).code);
    return { name: tutor.fullName, subjects: shortNames(tutor.subjectIds), exams: tutor.examIds.map(examShortName), verified: tutor.verifiedAt !== null };
  });

  app.post('/api/student/tutor', codeLimit, async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    const { tutor } = byCode(z.object({ code: z.string().max(20) }).parse(req.body).code);
    if (tutor.verifiedAt === null) throw new TutorError('no_tutor', 404);
    const student = studentRow(user.id);
    if (!student) throw new TutorError('not_found', 404);
    if (student.tutorId !== tutor.userId) {
      student.tutorId = tutor.userId;
      store.students.save(student);
      // "We'll let your parent know when a tutor is added", with the link to change the test themselves.
      // Only to a parent who approved the account: an 18 to 20 year old's parent email is unchecked, so
      // the link (which can set the test) could reach the student. At most once a day, so switching
      // tutors back and forth can't flood the parent or use up the day's email allowance.
      const now = new Date();
      const key = createHmac('sha256', config.SESSION_SECRET).update(`tutor-added:${user.id}`).digest('base64url').slice(0, 32);
      const sentToday = store.emailLog.rows.some((e) => e.kind === 'tutor-added' && e.key === key && now.getTime() - e.at.getTime() < 86_400_000);
      if (student.parentEmail && student.consentNeeded && student.approvedAt && !sentToday) {
        const link = `${config.APP_URL}/parent/${parentLinkToken(config.SESSION_SECRET, user.id, student.parentEmail, now)}`;
        sendQuietly(tutorAddedEmail(student, tutor.fullName, link));
        store.emailLog.insert({ kind: 'tutor-added', key, at: now });
      }
    }
    return studentTutorView(user);
  });

  app.delete('/api/student/tutor', async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    const student = studentRow(user.id);
    if (student?.tutorId) {
      student.tutorId = null;
      store.students.save(student);
    }
    return studentTutorView(user);
  });

  app.post('/api/student/requests', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    const body = z.object({ questionsPerDay: size, focusSubjectIds: focus, reason: note }).parse(req.body);
    askForChange(store, user, body, new Date());
    return studentTutorView(user);
  });

  app.delete('/api/student/requests/:id', async (req, reply) => {
    const user = await requireOpenStudent(req, reply);
    if (!user) return;
    cancelRequest(store, user, idParams.parse(req.params).id, new Date());
    return studentTutorView(user);
  });

  // --- P3: the parent's change. No sign-in: the signed link is the permission. ---

  const parentLimit = { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } };
  function fromLink(token: string) {
    const found = readParentLink(config.SESSION_SECRET, token, new Date(), studentRow);
    if (found === 'invalid') throw new TutorError('not_found', 404);
    if (found === 'expired') return 'expired' as const;
    const user = store.users.rows.find((u) => u.id === found.student.userId && u.onboardedAt);
    if (!user) throw new TutorError('not_found', 404);
    return { student: found.student, user };
  }

  app.get('/api/parent/:token', parentLimit, async (req, reply) => {
    const found = fromLink(tokenParams.parse(req.params).token);
    if (found === 'expired') return reply.code(410).send({ error: 'expired' });
    return {
      firstName: found.student.firstName,
      tutorName: tutorName(tutorOf(store, found.user.id)),
      test: currentSetup(store, found.user.id),
      subjects: testSubjects(store, found.user.id),
      minTestDays: minTestDays(store),
    };
  });

  app.post('/api/parent/:token', parentLimit, async (req, reply) => {
    const found = fromLink(tokenParams.parse(req.params).token);
    if (found === 'expired') return reply.code(410).send({ error: 'expired' });
    const body = z.object({ questionsPerDay: size, focusSubjectIds: focus, note, testDays: testDaysBody.optional() }).parse(req.body);
    parentChange(store, found.user.id, body, new Date());
    const t = tutorOf(store, found.user.id);
    const setup = currentSetup(store, found.user.id);
    if (t.user) sendQuietly(parentChangedEmail(t.user.email, tutorName(t), found.student, describe(setup), body.note, config.APP_URL));
    return { test: setup, tutorName: tutorName(t) };
  });
}
