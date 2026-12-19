import { ageBand, localDateKey } from '@linkedit/core';
import { quizzes, quizItems, subjects, users, userSettings, userSubjects, waitlist, type Db } from '@linkedit/db';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import {
  createPractice,
  getOrCreateDaily,
  getQuiz,
  learnerSettings,
  progress,
  QuizError,
  quizResults,
  saveAnswer,
  startQuiz,
  submitQuiz,
} from './quiz-service.js';

type User = typeof users.$inferSelect;
type RequireUser = (req: FastifyRequest, reply: FastifyReply) => Promise<User | null>;

import { SESSION_COOKIE } from './session.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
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
const settingsPatch = setupBody.omit({ timeZone: true }).partial().refine((b) => Object.keys(b).length > 0, 'Nothing to change');

export function registerLearnerRoutes(app: FastifyInstance, db: Db, requireUser: RequireUser) {
  /** A signed-in adult who has finished set-up. */
  async function requireLearner(req: FastifyRequest, reply: FastifyReply) {
    const user = await requireUser(req, reply);
    if (!user) return null;
    if (!user.onboardedAt) {
      reply.code(403).send({ error: 'not_onboarded' });
      return null;
    }
    return user;
  }

  async function adultSubjectIds(ids: string[]) {
    const rows = await db
      .select({ id: subjects.id })
      .from(subjects)
      .where(and(inArray(subjects.id, ids), eq(subjects.audience, 'adult')));
    return rows.map((r) => r.id);
  }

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
    if (band === 'under13') {
      // Under 13s cannot have an account: remove what Google gave us.
      await db.delete(users).where(eq(users.id, user.id));
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return reply.code(403).send({ error: 'too_young' });
    }
    // The date of birth itself is never stored.
    if (band === 'adult' && !user.onboardedAt) await db.update(users).set({ ageBand: 'adult' }).where(eq(users.id, user.id));
    return { route: band };
  });

  /** Until student sign-up opens (phase 3): keep only the email on the waitlist and close the account. */
  app.post('/api/onboarding/student-waitlist', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    if (user.onboardedAt) return reply.code(409).send({ error: 'already_onboarded' });
    await db.insert(waitlist).values({ email: user.email }).onConflictDoNothing();
    await db.delete(users).where(eq(users.id, user.id));
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });

  app.get('/api/subjects', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    return db
      .select({ id: subjects.id, name: subjects.name, shortName: subjects.shortName, blurb: subjects.blurb })
      .from(subjects)
      .where(eq(subjects.audience, 'adult'))
      .orderBy(asc(subjects.sortOrder));
  });

  app.post('/api/onboarding/setup', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    if (user.ageBand !== 'adult') return reply.code(403).send({ error: 'age_not_checked' });
    const body = setupBody.parse(req.body);
    const ids = await adultSubjectIds(body.subjectIds);
    if (ids.length === 0) return reply.code(400).send({ error: 'unknown_subjects' });

    await db.transaction(async (tx) => {
      const values = {
        questionsPerDay: body.questionsPerDay,
        morningReminder: body.morningReminder,
        eveningNudge: body.eveningNudge,
        timeZone: body.timeZone,
      };
      await tx.insert(userSettings).values({ userId: user.id, ...values }).onConflictDoUpdate({ target: userSettings.userId, set: values });
      await tx.delete(userSubjects).where(eq(userSubjects.userId, user.id));
      await tx.insert(userSubjects).values(ids.map((subjectId) => ({ userId: user.id, subjectId })));
      await tx.update(users).set({ onboardedAt: new Date() }).where(eq(users.id, user.id));
    });
    return { ok: true };
  });

  // --- Today (05), the quiz (06 to 08) ---

  app.get('/api/today', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const now = new Date();
    let quiz = null;
    try {
      quiz = await getOrCreateDaily(db, user.id, now);
    } catch (err) {
      if (!(err instanceof QuizError && err.code === 'no_questions')) throw err;
    }
    const p = await progress(db, user.id, now);
    return { quiz, streak: p.streak, focus: p.focus };
  });

  app.get('/api/quizzes/:id', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return getQuiz(db, user.id, quizParams.parse(req.params).id, new Date());
  });

  app.post('/api/quizzes/:id/start', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return startQuiz(db, user.id, quizParams.parse(req.params).id, new Date());
  });

  app.put('/api/quizzes/:id/answers/:position', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { id, position } = quizParams.extend({ position: z.coerce.number().int().min(1).max(200) }).parse(req.params);
    const { key } = z.object({ key: answerKey }).parse(req.body);
    await saveAnswer(db, user.id, id, position, key, new Date());
    return { ok: true };
  });

  app.post('/api/quizzes/:id/submit', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { id } = quizParams.parse(req.params);
    const { answers } = z
      .object({ answers: z.array(z.object({ position: z.number().int().min(1).max(200), key: answerKey })).max(200).default([]) })
      .parse(req.body ?? {});
    await submitQuiz(db, user.id, id, answers, new Date());
    return { ok: true };
  });

  app.get('/api/quizzes/:id/results', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return quizResults(db, user.id, quizParams.parse(req.params).id, new Date());
  });

  app.post('/api/quizzes/:id/practice', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return createPractice(db, user.id, quizParams.parse(req.params).id, new Date());
  });

  // --- Progress (09) and settings (13) ---

  app.get('/api/progress', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    return progress(db, user.id, new Date());
  });

  app.get('/api/settings', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { settings, subjects: chosen } = await learnerSettings(db, user.id);
    return {
      questionsPerDay: settings?.questionsPerDay ?? 10,
      morningReminder: settings?.morningReminder ?? true,
      eveningNudge: settings?.eveningNudge ?? true,
      timeZone: settings?.timeZone ?? 'Africa/Lagos',
      subjects: chosen,
    };
  });

  app.patch('/api/settings', async (req, reply) => {
    const user = await requireLearner(req, reply);
    if (!user) return;
    const { subjectIds, ...rest } = settingsPatch.parse(req.body);
    const ids = subjectIds ? await adultSubjectIds(subjectIds) : null;
    if (ids && ids.length === 0) return reply.code(400).send({ error: 'unknown_subjects' });
    await db.transaction(async (tx) => {
      if (Object.keys(rest).length) await tx.update(userSettings).set(rest).where(eq(userSettings.userId, user.id));
      if (ids) {
        await tx.delete(userSubjects).where(eq(userSubjects.userId, user.id));
        await tx.insert(userSubjects).values(ids.map((subjectId) => ({ userId: user.id, subjectId })));
      }
    });
    return { ok: true };
  });

  // --- Your data ---

  app.get('/api/me/export', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    const { settings, subjects: chosen } = await learnerSettings(db, user.id);
    const myQuizzes = await db.select().from(quizzes).where(eq(quizzes.userId, user.id)).orderBy(asc(quizzes.createdAt));
    const items = myQuizzes.length
      ? await db.select().from(quizItems).where(inArray(quizItems.quizId, myQuizzes.map((q) => q.id)))
      : [];
    const { googleId: _googleId, ...account } = user;
    reply.header('content-disposition', 'attachment; filename="linkedit-my-data.json"');
    return {
      exportedAt: new Date().toISOString(),
      account,
      settings,
      subjects: chosen,
      quizzes: myQuizzes.map((q) => ({ ...q, answers: items.filter((i) => i.quizId === q.id) })),
    };
  });

  app.delete('/api/me', async (req, reply) => {
    const user = await requireUser(req, reply);
    if (!user) return;
    await db.delete(users).where(eq(users.id, user.id)); // settings, subjects and quizzes cascade
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return { ok: true };
  });
}
