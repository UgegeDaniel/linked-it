import {
  focusTopics,
  isPastDeadline,
  localDateKey,
  pickQuizQuestions,
  quizSeconds,
  scoreQuiz,
  splitEvenly,
  streakDays,
  type AnswerRecord,
  type Candidate,
} from '@linkedit/core';
import { questions, quizItems, quizzes, subjects, topics, userSettings, userSubjects, type Db } from '@linkedit/db';
import { and, asc, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

export class QuizError extends Error {
  constructor(
    readonly code: 'not_found' | 'already_submitted' | 'not_started' | 'time_up' | 'no_questions' | 'nothing_missed' | 'expired',
    readonly status: number,
  ) {
    super(code);
  }
}

type Quiz = typeof quizzes.$inferSelect;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

export async function learnerSettings(db: Db, userId: string) {
  const settings = await db.query.userSettings.findFirst({ where: eq(userSettings.userId, userId) });
  const chosen = await db
    .select({ id: subjects.id, name: subjects.name, shortName: subjects.shortName })
    .from(userSubjects)
    .innerJoin(subjects, eq(subjects.id, userSubjects.subjectId))
    .where(eq(userSubjects.userId, userId))
    .orderBy(asc(subjects.sortOrder));
  return { settings: settings ?? null, subjects: chosen };
}

/** This learner's answers to submitted daily quizzes, the log that drives repeats and accuracy. */
async function answerLog(db: Db, userId: string) {
  return db
    .select({
      questionId: quizItems.questionId,
      correct: quizItems.correct,
      answeredAt: quizzes.submittedAt,
      topicId: topics.id,
      topicName: topics.name,
    })
    .from(quizItems)
    .innerJoin(quizzes, eq(quizzes.id, quizItems.quizId))
    .innerJoin(questions, eq(questions.id, quizItems.questionId))
    .innerJoin(topics, eq(topics.id, questions.topicId))
    .where(and(eq(quizzes.userId, userId), eq(quizzes.kind, 'daily'), isNotNull(quizzes.submittedAt)));
}

async function ownQuiz(db: Db, userId: string, quizId: string): Promise<Quiz> {
  const quiz = await db.query.quizzes.findFirst({ where: and(eq(quizzes.id, quizId), eq(quizzes.userId, userId)) });
  if (!quiz) throw new QuizError('not_found', 404);
  return quiz;
}

/** Locks the quiz row so answers, submission and grading never interleave. */
async function lockQuiz(tx: Tx, quizId: string): Promise<Quiz> {
  const [quiz] = await tx.select().from(quizzes).where(eq(quizzes.id, quizId)).for('update');
  return quiz!;
}

/** Marks every item against the answer key (kept with the item) and closes the quiz. Caller holds the lock. */
async function grade(tx: Tx, quizId: string, now: Date): Promise<void> {
  await tx.execute(sql`
    update quiz_items qi
    set answer_key = q.answer_key, correct = (qi.chosen_key is not null and qi.chosen_key = q.answer_key)
    from questions q where q.id = qi.question_id and qi.quiz_id = ${quizId}`);
  const [{ n } = { n: 0 }] = await tx
    .select({ n: sql<number>`count(*)::int` })
    .from(quizItems)
    .where(and(eq(quizItems.quizId, quizId), eq(quizItems.correct, true)));
  await tx.update(quizzes).set({ submittedAt: now, correct: n }).where(eq(quizzes.id, quizId));
}

/** Grades and closes the quiz. Safe to call twice. */
async function finalize(db: Db, quizId: string, now: Date): Promise<void> {
  await db.transaction(async (tx) => {
    const quiz = await lockQuiz(tx, quizId);
    if (!quiz.submittedAt) await grade(tx, quizId, now);
  });
}

function expired(quiz: Quiz, now: Date) {
  return quiz.startedAt !== null && quiz.submittedAt === null && isPastDeadline(quiz.startedAt, quiz.durationSeconds, now);
}

/** A started quiz whose time has run out is submitted as it stands (leaving submits it). */
async function finalizeIfExpired(db: Db, quiz: Quiz, now: Date): Promise<Quiz> {
  if (!expired(quiz, now)) return quiz;
  await finalize(db, quiz.id, now);
  return (await db.query.quizzes.findFirst({ where: eq(quizzes.id, quiz.id) }))!;
}

/** Submits every quiz of this learner that was started and left past its time, on any day. */
async function finalizeAbandoned(db: Db, userId: string, now: Date): Promise<void> {
  const open = await db
    .select()
    .from(quizzes)
    .where(and(eq(quizzes.userId, userId), isNotNull(quizzes.startedAt), isNull(quizzes.submittedAt)));
  for (const quiz of open) if (expired(quiz, now)) await finalize(db, quiz.id, now);
}

function status(q: Quiz) {
  return q.submittedAt ? 'done' : q.startedAt ? 'in_progress' : 'ready';
}

async function quizSummary(db: Db, quiz: Quiz) {
  const rows = await db
    .select({
      subjectId: subjects.id,
      subjectName: subjects.name,
      shortName: subjects.shortName,
      sortOrder: subjects.sortOrder,
      topicId: topics.id,
      topicName: topics.name,
      notes: topics.notes,
    })
    .from(quizItems)
    .innerJoin(questions, eq(questions.id, quizItems.questionId))
    .innerJoin(subjects, eq(subjects.id, questions.subjectId))
    .innerJoin(topics, eq(topics.id, questions.topicId))
    .where(eq(quizItems.quizId, quiz.id))
    .orderBy(asc(quizItems.position));

  const split = new Map<string, { subjectId: string; shortName: string; count: number }>();
  const notes = new Map<string, { subjectId: string; subjectName: string; topicName: string; notes: string }>();
  for (const r of rows) {
    const s = split.get(r.subjectId) ?? { subjectId: r.subjectId, shortName: r.shortName, count: 0 };
    s.count += 1;
    split.set(r.subjectId, s);
    if (!notes.has(r.topicId)) notes.set(r.topicId, { subjectId: r.subjectId, subjectName: r.subjectName, topicName: r.topicName, notes: r.notes });
  }
  return {
    id: quiz.id,
    kind: quiz.kind,
    status: status(quiz),
    total: quiz.total,
    durationSeconds: quiz.durationSeconds,
    percent: quiz.submittedAt ? Math.round(((quiz.correct ?? 0) / Math.max(quiz.total, 1)) * 100) : null,
    split: [...split.values()],
    notes: [...notes.values()],
  };
}

async function createQuiz(db: Db, userId: string, kind: 'daily' | 'practice', forDate: string, questionIds: string[]) {
  if (questionIds.length === 0) throw new QuizError('no_questions', 409);
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(quizzes)
      .values({ userId, kind, forDate, total: questionIds.length, durationSeconds: quizSeconds(questionIds.length) })
      .onConflictDoNothing()
      .returning();
    const quiz = inserted[0];
    if (!quiz) return null; // another request created today's quiz first
    await tx.insert(quizItems).values(questionIds.map((questionId, i) => ({ quizId: quiz.id, position: i + 1, questionId })));
    return quiz;
  });
}

export async function todayKey(db: Db, userId: string, now: Date) {
  const { settings } = await learnerSettings(db, userId);
  return localDateKey(now, settings?.timeZone ?? 'Africa/Lagos');
}

/** Today's daily quiz, created on first request. */
export async function getOrCreateDaily(db: Db, userId: string, now: Date) {
  const { settings, subjects: chosen } = await learnerSettings(db, userId);
  const timeZone = settings?.timeZone ?? 'Africa/Lagos';
  const today = localDateKey(now, timeZone);
  await finalizeAbandoned(db, userId, now);
  const find = () => db.query.quizzes.findFirst({ where: and(eq(quizzes.userId, userId), eq(quizzes.kind, 'daily'), eq(quizzes.forDate, today)) });

  let quiz = await find();
  if (!quiz) {
    const subjectIds = chosen.map((s) => s.id);
    const split = splitEvenly(settings?.questionsPerDay ?? 10, subjectIds);
    const pool = subjectIds.length
      ? await db
          .select({ id: questions.id, subjectId: questions.subjectId })
          .from(questions)
          .where(and(eq(questions.status, 'approved'), inArray(questions.subjectId, subjectIds)))
          .orderBy(sql`random()`)
      : [];
    const logs = new Map<string, AnswerRecord[]>();
    for (const a of await answerLog(db, userId)) {
      const list = logs.get(a.questionId) ?? [];
      list.push({ questionId: a.questionId, correct: a.correct === true, answeredAt: a.answeredAt! });
      logs.set(a.questionId, list);
    }
    const candidates: Candidate[] = pool.map((q) => ({ ...q, log: logs.get(q.id) ?? [] }));
    await createQuiz(db, userId, 'daily', today, pickQuizQuestions(split, candidates, now, (d) => localDateKey(d, timeZone)));
    quiz = await find();
  }
  return quizSummary(db, await finalizeIfExpired(db, quiz!, now));
}

export async function getQuiz(db: Db, userId: string, quizId: string, now: Date) {
  return quizSummary(db, await finalizeIfExpired(db, await ownQuiz(db, userId, quizId), now));
}

export async function startQuiz(db: Db, userId: string, quizId: string, now: Date) {
  let quiz = await finalizeIfExpired(db, await ownQuiz(db, userId, quizId), now);
  if (quiz.submittedAt) throw new QuizError('already_submitted', 409);
  // A daily quiz belongs to its day: one left untaken can't be done later to fill a missed day.
  if (!quiz.startedAt && quiz.kind === 'daily' && quiz.forDate !== (await todayKey(db, userId, now))) throw new QuizError('expired', 409);
  if (!quiz.startedAt) {
    await db.update(quizzes).set({ startedAt: now }).where(and(eq(quizzes.id, quiz.id), isNull(quizzes.startedAt)));
    quiz = (await db.query.quizzes.findFirst({ where: eq(quizzes.id, quiz.id) }))!;
  }
  const items = await db
    .select({
      position: quizItems.position,
      chosenKey: quizItems.chosenKey,
      subjectName: subjects.name,
      topicName: topics.name,
      prompt: questions.prompt,
      options: questions.options,
    })
    .from(quizItems)
    .innerJoin(questions, eq(questions.id, quizItems.questionId))
    .innerJoin(subjects, eq(subjects.id, questions.subjectId))
    .innerJoin(topics, eq(topics.id, questions.topicId))
    .where(eq(quizItems.quizId, quiz.id))
    .orderBy(asc(quizItems.position));
  return { id: quiz.id, startedAt: quiz.startedAt!.toISOString(), durationSeconds: quiz.durationSeconds, serverNow: now.toISOString(), questions: items };
}

export async function saveAnswer(db: Db, userId: string, quizId: string, position: number, key: string, now: Date) {
  const { id } = await ownQuiz(db, userId, quizId);
  const outcome = await db.transaction(async (tx) => {
    const quiz = await lockQuiz(tx, id);
    if (quiz.submittedAt) return 'already_submitted' as const;
    if (!quiz.startedAt) return 'not_started' as const;
    if (isPastDeadline(quiz.startedAt, quiz.durationSeconds, now)) {
      await grade(tx, id, now);
      return 'time_up' as const;
    }
    const updated = await tx
      .update(quizItems)
      .set({ chosenKey: key, answeredAt: now })
      .where(and(eq(quizItems.quizId, id), eq(quizItems.position, position)))
      .returning({ position: quizItems.position });
    return updated.length ? ('ok' as const) : ('not_found' as const);
  });
  if (outcome === 'not_found') throw new QuizError('not_found', 404);
  if (outcome !== 'ok') throw new QuizError(outcome, 409);
}

/** Submits the quiz, first saving any last answers sent with it (those after the deadline are ignored). */
export async function submitQuiz(db: Db, userId: string, quizId: string, answers: { position: number; key: string }[], now: Date) {
  const { id } = await ownQuiz(db, userId, quizId);
  const outcome = await db.transaction(async (tx) => {
    const quiz = await lockQuiz(tx, id);
    if (quiz.submittedAt) return 'ok' as const;
    if (!quiz.startedAt) return 'not_started' as const;
    if (!isPastDeadline(quiz.startedAt, quiz.durationSeconds, now)) {
      for (const a of answers) {
        await tx
          .update(quizItems)
          .set({ chosenKey: a.key, answeredAt: now })
          .where(and(eq(quizItems.quizId, id), eq(quizItems.position, a.position)));
      }
    }
    await grade(tx, id, now);
    return 'ok' as const;
  });
  if (outcome !== 'ok') throw new QuizError(outcome, 409);
}

export async function quizResults(db: Db, userId: string, quizId: string, now: Date) {
  const quiz = await finalizeIfExpired(db, await ownQuiz(db, userId, quizId), now);
  if (!quiz.submittedAt) throw new QuizError('not_started', 409);
  const items = await db
    .select({
      position: quizItems.position,
      chosenKey: quizItems.chosenKey,
      correct: quizItems.correct,
      subjectId: subjects.id,
      shortName: subjects.shortName,
      prompt: questions.prompt,
      options: questions.options,
      answerKey: sql<string>`coalesce(${quizItems.answerKey}, ${questions.answerKey})`,
      explanation: questions.explanation,
    })
    .from(quizItems)
    .innerJoin(questions, eq(questions.id, quizItems.questionId))
    .innerJoin(subjects, eq(subjects.id, questions.subjectId))
    .where(eq(quizItems.quizId, quiz.id))
    .orderBy(asc(quizItems.position));

  const score = scoreQuiz(items);
  const shortName = new Map(items.map((i) => [i.subjectId, i.shortName]));
  const textOf = (opts: { key: string; text: string }[], key: string | null) => opts.find((o) => o.key === key)?.text ?? null;
  const secondsTaken = Math.min(quiz.durationSeconds, Math.round((quiz.submittedAt.getTime() - quiz.startedAt!.getTime()) / 1000));
  return {
    id: quiz.id,
    kind: quiz.kind,
    correct: score.correct,
    total: score.total,
    percent: score.percent,
    secondsTaken,
    durationSeconds: quiz.durationSeconds,
    bySubject: score.bySubject.map((s) => ({ ...s, shortName: shortName.get(s.subjectId)! })),
    review: items.map((i) => ({
      position: i.position,
      shortName: i.shortName,
      prompt: i.prompt,
      correct: i.correct === true,
      chosenKey: i.chosenKey,
      chosenText: textOf(i.options, i.chosenKey),
      answerKey: i.answerKey,
      answerText: textOf(i.options, i.answerKey)!,
      explanation: i.explanation,
    })),
  };
}

/** A practice round of the questions missed in a finished quiz. It does not count towards the streak or repeats. */
export async function createPractice(db: Db, userId: string, fromQuizId: string, now: Date) {
  const from = await ownQuiz(db, userId, fromQuizId);
  if (!from.submittedAt) throw new QuizError('not_started', 409);
  const missed = await db
    .select({ questionId: quizItems.questionId })
    .from(quizItems)
    .where(and(eq(quizItems.quizId, from.id), eq(quizItems.correct, false)))
    .orderBy(asc(quizItems.position));
  if (missed.length === 0) throw new QuizError('nothing_missed', 409);
  const quiz = await createQuiz(db, userId, 'practice', await todayKey(db, userId, now), missed.map((m) => m.questionId));
  return quizSummary(db, quiz!);
}

export async function progress(db: Db, userId: string, now: Date) {
  await finalizeAbandoned(db, userId, now);
  const today = await todayKey(db, userId, now);
  const daily = await db
    .select({ id: quizzes.id, forDate: quizzes.forDate, correct: quizzes.correct, total: quizzes.total })
    .from(quizzes)
    .where(and(eq(quizzes.userId, userId), eq(quizzes.kind, 'daily'), isNotNull(quizzes.submittedAt)))
    .orderBy(desc(quizzes.forDate));

  const log = await answerLog(db, userId);
  const right = log.filter((a) => a.correct === true).length;

  const last10 = daily.slice(0, 10).reverse();
  const bySubject = last10.length
    ? await db
        .select({
          quizId: quizItems.quizId,
          subjectId: questions.subjectId,
          right: sql<number>`count(*) filter (where ${quizItems.correct})::int`,
          total: sql<number>`count(*)::int`,
        })
        .from(quizItems)
        .innerJoin(questions, eq(questions.id, quizItems.questionId))
        .where(inArray(quizItems.quizId, last10.map((q) => q.id)))
        .groupBy(quizItems.quizId, questions.subjectId)
    : [];

  const { subjects: chosen } = await learnerSettings(db, userId);
  return {
    streak: streakDays(daily.map((q) => q.forDate), today),
    accuracy: log.length ? Math.round((right / log.length) * 100) : null,
    quizzesDone: daily.length,
    projectsHandedIn: 0,
    subjects: chosen.map((s) => ({ id: s.id, shortName: s.shortName })),
    trend: last10.map((q) => ({
      date: q.forDate,
      percent: Math.round(((q.correct ?? 0) / Math.max(q.total, 1)) * 100),
      bySubject: Object.fromEntries(
        bySubject.filter((b) => b.quizId === q.id).map((b) => [b.subjectId, Math.round((b.right / Math.max(b.total, 1)) * 100)]),
      ),
    })),
    focus: focusTopics(log.map((a) => ({ topicId: a.topicId, topicName: a.topicName, correct: a.correct === true }))),
  };
}
