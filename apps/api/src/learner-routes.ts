import { ageBand, checkProfile, EXTRA_SOURCES, examSubject, isTestDay, localDateKey, MAX_STUDENT_EXAMS, missingRequired, needsProfileUpdate } from '@linkedit/core';
import { THEME_IDS, THEME_MODES, type Store, type Student, type User } from '@linkedit/store';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { deleteAccount as removeAccount } from './accounts.js';
import {
  createPractice,
  getOrCreateDaily,
  getQuiz,
  learnerSettings,
  todayKey,
  progress,
  isFinal,
  QuizError,
  quizResults,
  saveAnswer,
  startQuiz,
  submitQuiz,
} from './quiz-service.js';
import { getProject, handIn, projectPost, projectSummary, setMilestone } from './project-service.js';
import {
  canEditOwnEmails,
  chooseTestDays,
  emailSchedule,
  emailsSetBy,
  minTestDays,
  scheduleBody,
  setEmailSchedule,
  testDaysBody,
  withoutSetBy,
} from './schedule-service.js';
import { createExtra, ExtraError, mayStartLate, openOverdue, studentHistory, studentToday } from './student-test-service.js';
import { studentResults } from './results-service.js';
import { SESSION_COOKIE } from './session.js';

type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

// A real calendar date (not 31 February) from 1900 on: it is stored as typed, so it must mean what it says.
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => s >= '1900-01-01' && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), 'Not a real date');
const timeZone = z.string().refine((tz) => {
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}, 'Unknown time zone');
const quizParams = z.object({ id: z.string().uuid() });
const answerKey = z.enum(['A', 'B', 'C', 'D']);

const MIN_PER_DAY = 3;
const MAX_PER_DAY = 30;

const setupBody = z.object({
  subjectIds: z.array(z.string()).min(1).max(10),
  questionsPerDay: z.number().int().min(MIN_PER_DAY).max(MAX_PER_DAY),
  morningReminder: z.boolean(),
  eveningNudge: z.boolean(),
  timeZone,
});

// The time zone is set once at sign-up; changing it could move quizzes onto other days.
const settingsPatch = setupBody
  .omit({ timeZone: true })
  .extend({ theme: z.enum(THEME_IDS), mode: z.enum(THEME_MODES), testDays: testDaysBody, emails: scheduleBody })
  .partial()
  .refine((b) => Object.keys(b).length > 0, 'Nothing to change');

/** Keeps only adult subjects that exist in the question bank. */
export function knownSubjects(store: Store, ids: string[]): string[] {
  return ids.filter((id) => store.subject(id) && !examSubject(id));
}

export function registerLearnerRoutes(app: FastifyInstance, store: Store, requireUser: RequireUser) {
  /** A signed-in learner, adult or student, who has finished sign-up. */
  async function requireOnboarded(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (!user.onboardedAt) {
      reply.code(403).send({ error: 'not_onboarded' });
      return null;
    }
    return user;
  }

  /** A signed-in adult who has finished set-up: the quiz, project and progress are adults' for now. */
  async function requireLearner(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireOnboarded(req, reply);
    if (!user) return null;
    if (user.ageBand !== 'adult') {
      reply.code(403).send({ error: 'student_account' });
      return null;
    }
    return user;
  }

  /** A signed-in student whose account is open. */
  async function requireStudent(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireOnboarded(req, reply);
    if (!user) return null;
    if (user.ageBand !== 'student') {
      reply.code(403).send({ error: 'not_a_student' });
      return null;
    }
    return user;
  }

  /** Adults' subjects: those in the question bank, apart from students' exam subjects. */
  const adultSubjects = () => store.content.subjects.filter((s) => !examSubject(s.id));

  const deleteAccount = (userId: string) => removeAccount(store, userId);

  // --- Sign-up: who and age (03), then subjects and quiz size (04) ---

  app.post('/api/onboarding/age', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const body = z.object({ dateOfBirth: isoDate, timeZone: timeZone.default('Africa/Lagos') }).parse(req.body);
    const dob = new Date(`${body.dateOfBirth}T00:00:00Z`);
    // Age is counted on the person's own calendar day, not UTC's, so birthdays turn over at their midnight.
    const today = new Date(`${localDateKey(new Date(), body.timeZone)}T00:00:00Z`);
    if (Number.isNaN(dob.getTime()) || dob.getTime() > today.getTime()) return reply.code(400).send({ error: 'invalid_date' });

    const band = ageBand(dob, today);
    // Once a parent has been asked, the date can't change: a new one could skip their approval.
    const student = store.students.rows.find((s) => s.userId === user.id);
    if (student?.consentSentAt && !student.approvedAt && !user.onboardedAt) return reply.code(409).send({ error: 'awaiting_approval' });
    if (band === 'under13') {
      // Under 13s cannot have an account: remove what Google gave us.
      deleteAccount(user.id);
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.code(403).send({ error: 'too_young' });
    }
    // Kept to show the learner's age and, for students, in their parent's approval email.
    if (!user.onboardedAt) {
      user.ageBand = band;
      user.dateOfBirth = body.dateOfBirth;
      store.users.save(user);
      // Now an adult: a student sign-up started earlier no longer applies.
      if (band === 'adult') store.students.remove((s) => s.userId === user.id);
    }
    return { route: band };
  });

  app.get('/api/subjects', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    return adultSubjects().map(({ id, name, shortName, blurb }) => ({ id, name, shortName, blurb }));
  });

  app.post('/api/onboarding/setup', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    if (user.ageBand !== 'adult') return reply.code(403).send({ error: 'age_not_checked' });
    const body = setupBody.extend({ theme: z.enum(THEME_IDS).optional(), mode: z.enum(THEME_MODES).optional() }).parse(req.body);
    const ids = knownSubjects(store, body.subjectIds);
    if (ids.length === 0) return reply.code(400).send({ error: 'unknown_subjects' });

    const values = {
      userId: user.id,
      subjectIds: ids,
      questionsPerDay: body.questionsPerDay,
      morningReminder: body.morningReminder,
      eveningNudge: body.eveningNudge,
      timeZone: body.timeZone,
    };
    const existing = store.settings.rows.find((s) => s.userId === user.id);
    if (existing) {
      Object.assign(existing, values);
      store.settings.save(existing);
    } else store.settings.insert({ ...values, theme: body.theme ?? 'ember', mode: body.mode ?? 'light', focusSubjectIds: [], testDays: 'every' });
    user.onboardedAt = new Date();
    store.users.save(user);
    return { ok: true };
  });

  // --- Today (05), the quiz (06 to 08) ---

  app.get('/api/today', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const now = new Date();
    // On a rest day (the learner chose their test days) there is no daily quiz.
    const restDay = !isTestDay(todayKey(store, user.id, now), learnerSettings(store, user.id).settings?.testDays ?? 'every');
    let quiz = null;
    if (!restDay) {
      try {
        quiz = getOrCreateDaily(store, user.id, now);
      } catch (err) {
        if (!(err instanceof QuizError && err.code === 'no_questions')) throw err;
      }
    }
    const p = progress(store, user.id, now);
    return { quiz, restDay, streak: p.streak, focus: p.focus, project: projectSummary(store, user.id, now) };
  });

  // --- Weekly project (10-12) ---

  const projectParams = z.object({ id: z.string().uuid() });

  app.get('/api/project', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return getProject(store, user.id, new Date());
  });

  app.put('/api/project/:id/milestones/:index', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { id, index } = z.object({ id: z.string().uuid(), index: z.coerce.number().int().min(0).max(100) }).parse(req.params);
    const { done } = z.object({ done: z.boolean() }).parse(req.body);
    return setMilestone(store, user.id, id, index, done, new Date());
  });

  app.post('/api/project/:id/hand-in', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { id } = projectParams.parse(req.params);
    const body = z
      .object({
        link: z
          .string()
          .trim()
          .url()
          .max(500)
          .refine((u) => /^https?:\/\//i.test(u), 'Use a web link'),
        ticked: z.array(z.string().max(100)).max(20).default([]),
      })
      .parse(req.body);
    return handIn(store, user.id, id, body, new Date());
  });

  app.get('/api/project/:id/post', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { id } = projectParams.parse(req.params);
    return projectPost(store, user.id, id, new Date());
  });

  // A quiz is the learner's own (each call checks), so these serve adults' quizzes and students' tests alike.

  app.get('/api/quizzes/:id', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    return getQuiz(store, user.id, quizParams.parse(req.params).id, new Date());
  });

  app.post('/api/quizzes/:id/start', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    const now = new Date();
    // A student's overdue test may be taken after its day; an adult's missed day stays missed.
    const lateOk = user.ageBand === 'student' ? mayStartLate(store, user, now) : undefined;
    return startQuiz(store, user.id, quizParams.parse(req.params).id, now, lateOk);
  });

  app.put('/api/quizzes/:id/answers/:position', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    const { id, position } = quizParams.extend({ position: z.coerce.number().int().min(1).max(200) }).parse(req.params);
    const { key } = z.object({ key: answerKey }).parse(req.body);
    saveAnswer(store, user.id, id, position, key, new Date());
    return { ok: true };
  });

  app.post('/api/quizzes/:id/submit', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    const { id } = quizParams.parse(req.params);
    const { answers } = z
      .object({
        answers: z
          .array(z.object({ position: z.number().int().min(1).max(200), key: answerKey, at: z.string().datetime().transform((s) => new Date(s)).optional() }))
          .max(200)
          .default([]),
      })
      .parse(req.body ?? {});
    submitQuiz(store, user.id, id, answers, new Date());
    return { ok: true };
  });

  app.get('/api/quizzes/:id/results', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    return quizResults(store, user.id, quizParams.parse(req.params).id, new Date());
  });

  app.post('/api/quizzes/:id/practice', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return createPractice(store, user.id, quizParams.parse(req.params).id, new Date());
  });

  // --- Students: Today (S6), overdue and extra tests (S12), history (S11) ---

  app.get('/api/student/today', async (req, reply) => {
    const user = await requireStudent(req, reply);
    if (!user) return;
    return studentToday(store, user, new Date());
  });

  // --- Students: their country, region, class and exams (Settings › Profile). Saving never changes subjects. ---

  /** A student whose account is open, and their sign-up row; anyone else gets 404. */
  async function requireOpenStudent(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    const student = user.ageBand === 'student' && user.onboardedAt ? store.students.rows.find((s) => s.userId === user.id && s.approvedAt) : undefined;
    if (!student) {
      reply.code(404).send({ error: 'not_found' });
      return null;
    }
    return { user, student };
  }

  function profileOf(student: Student) {
    const subjectIds = store.settings.rows.find((s) => s.userId === student.userId)?.subjectIds ?? [];
    return {
      country: student.country,
      region: student.region,
      classId: student.classId,
      examIds: student.examIds,
      profileUpdate: needsProfileUpdate(student),
      missingRequired: missingRequired(student.examIds, subjectIds),
    };
  }

  app.get('/api/student/profile', async (req, reply) => {
    const who = await requireOpenStudent(req, reply);
    if (!who) return;
    return profileOf(who.student);
  });

  app.put('/api/student/profile', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const who = await requireOpenStudent(req, reply);
    if (!who) return;
    const body = z
      .object({
        country: z.string().max(60),
        region: z.string().max(60).nullable(),
        classId: z.string().max(40),
        examIds: z.array(z.string().max(40)).min(1).max(MAX_STUDENT_EXAMS),
      })
      .strict()
      .parse(req.body);
    const examIds = [...new Set(body.examIds)];
    const problem = checkProfile({ ...body, examIds });
    if (problem) return reply.code(400).send({ error: problem });
    Object.assign(who.student, { country: body.country, region: body.region, classId: body.classId, examIds });
    store.students.save(who.student);
    return profileOf(who.student);
  });

  app.post('/api/student/overdue/:date', async (req, reply) => {
    const user = await requireStudent(req, reply);
    if (!user) return;
    const { date } = z.object({ date: isoDate }).parse(req.params);
    return openOverdue(store, user, date, new Date());
  });

  app.post('/api/student/extra', { config: { rateLimit: { max: 20, timeWindow: '1 minute' } } }, async (req, reply) => {
    const user = await requireStudent(req, reply);
    if (!user) return;
    const body = z
      .object({ counts: z.record(z.string().max(60), z.number().int().min(0).max(60)), from: z.enum(EXTRA_SOURCES) })
      .parse(req.body);
    try {
      return createExtra(store, user, body.counts, body.from, new Date());
    } catch (err) {
      if (err instanceof ExtraError) return reply.code(err.code === 'too_many_extra' ? 429 : 400).send({ error: err.code });
      throw err;
    }
  });

  app.get('/api/student/history', async (req, reply) => {
    const user = await requireStudent(req, reply);
    if (!user) return;
    return studentHistory(store, user, new Date());
  });

  app.get('/api/student/results', async (req, reply) => {
    const user = await requireStudent(req, reply);
    if (!user) return;
    const { range } = z.object({ range: z.enum(['30d', 'all']).default('30d') }).parse(req.query);
    return studentResults(store, user.id, new Date(), range);
  });

  // --- Progress (09) and settings (13) ---

  app.get('/api/progress', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return progress(store, user.id, new Date());
  });

  app.get('/api/settings', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    const { settings, subjects: adultSubjects } = learnerSettings(store, user.id);
    // Students' subjects are exam subjects, which aren't in the adult question bank.
    const subjects = user.ageBand === 'adult' ? adultSubjects : (settings?.subjectIds ?? []).flatMap((id) => examSubject(id) ?? []);
    const schedule = emailSchedule(store, user.id);
    const student = store.students.rows.find((s) => s.userId === user.id);
    return {
      questionsPerDay: settings?.questionsPerDay ?? 10,
      morningReminder: settings?.morningReminder ?? true,
      eveningNudge: settings?.eveningNudge ?? true,
      timeZone: settings?.timeZone ?? 'Africa/Lagos',
      theme: settings?.theme ?? 'ember',
      mode: settings?.mode ?? 'light',
      subjects: subjects.map(({ id, name, shortName }) => ({ id, name, shortName })),
      testDays: settings?.testDays ?? 'every',
      minTestDays: minTestDays(store),
      emails: withoutSetBy(schedule),
      emailsSetBy: emailsSetBy(store, user, schedule.setBy),
      // Adults choose their own test days; students' are set by their tutor, parent or the admin.
      canEditTestDays: user.ageBand === 'adult',
      canEditEmails: canEditOwnEmails(user, new Date()),
      // Whether a parent gets the weekly report, so the page shows when it goes.
      parentReport: Boolean(student?.parentEmail && student.approvedAt),
    };
  });

  app.patch('/api/settings', async (req, reply) => {
    const user = await requireOnboarded(req, reply);
    if (!user) return;
    const patch = settingsPatch.parse(req.body);
    const now = new Date();
    // A student's test is set with their tutor and parent (phase 5): they choose the look, and from 18 their email times.
    const studentMay = (k: string) => k === 'theme' || k === 'mode' || (k === 'emails' && canEditOwnEmails(user, now));
    if (user.ageBand !== 'adult' && Object.keys(patch).some((k) => !studentMay(k))) return reply.code(403).send({ error: 'ask_your_tutor' });
    const { subjectIds, testDays, emails, ...rest } = patch;
    const ids = subjectIds ? knownSubjects(store, subjectIds) : null;
    if (ids && ids.length === 0) return reply.code(400).send({ error: 'unknown_subjects' });
    const settings = store.settings.rows.find((s) => s.userId === user.id);
    if (!settings) return reply.code(409).send({ error: 'not_onboarded' });
    const days = testDays === undefined ? null : chooseTestDays(store, testDays, settings.testDays);
    if (days && 'error' in days) return reply.code(400).send({ error: days.error });
    Object.assign(settings, rest, ids ? { subjectIds: ids } : {}, days ? { testDays: days.days } : {});
    store.settings.save(settings);
    if (emails) setEmailSchedule(store, user.id, emails, user.id, now);
    return { ok: true };
  });

  // --- Your data ---

  app.get('/api/me/export', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { googleId: _googleId, sessionEpoch: _epoch, ...account } = user;
    const student = store.students.rows.find((s) => s.userId === user.id);
    const myQuizzes = store.quizzes.rows.filter((q) => q.userId === user.id);
    reply.header('content-disposition', 'attachment; filename="linkedit-my-data.json"');
    return {
      exportedAt: new Date().toISOString(),
      account,
      settings: store.settings.rows.find((s) => s.userId === user.id) ?? null,
      // The approval link's secret stays out: it would still approve the account.
      student: student ? { ...student, consentNonce: undefined } : null,
      tutor: store.tutors.rows.find((t) => t.userId === user.id) ?? null,
      changeRequests: store.requests.rows.filter((r) => r.studentId === user.id),
      projects: store.projects.rows.filter((p) => p.userId === user.id),
      signIns: store.signIns.rows.filter((s) => s.userId === user.id).map(({ at, device, place }) => ({ at, device, place })),
      quizzes: myQuizzes.map((q) => ({
        ...q,
        answers: store.answers.rows
          .filter((a) => a.quizId === q.id)
          // Answer keys are recorded when a quiz is made; keep them hidden until its marks are final.
          .map((a) => (isFinal(q) ? a : { ...a, answerKey: null, correct: null })),
      })),
    };
  });

  app.delete('/api/me', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    deleteAccount(user.id);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
}
