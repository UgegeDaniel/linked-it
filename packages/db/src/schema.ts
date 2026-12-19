import { sql } from 'drizzle-orm';
import {
  boolean,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core';

export const roleEnum = pgEnum('role', ['learner', 'admin']);
// 'teen' is from milestone 1 (13 to 17) and is no longer written; students are 13 to 20.
export const ageBandEnum = pgEnum('age_band', ['under13', 'teen', 'adult', 'student']);

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  googleId: text('google_id').notNull().unique(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  pictureUrl: text('picture_url'),
  role: roleEnum('role').notNull().default('learner'),
  // Date of birth is used only to set the age band; it is not stored.
  ageBand: ageBandEnum('age_band'),
  onboardedAt: timestamp('onboarded_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});

export const userSettings = pgTable('user_settings', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  questionsPerDay: integer('questions_per_day').notNull().default(10),
  difficulty: text('difficulty').notNull().default('adaptive'),
  sheetSync: boolean('sheet_sync').notNull().default(false),
  morningReminder: boolean('morning_reminder').notNull().default(true),
  eveningNudge: boolean('evening_nudge').notNull().default(true),
  /** IANA time zone; decides which calendar day a quiz belongs to. */
  timeZone: text('time_zone').notNull().default('Africa/Lagos'),
});

export const waitlist = pgTable('waitlist', {
  email: text('email').primaryKey(),
  joinedOn: date('joined_on').notNull().defaultNow(),
});

// --- Question bank: shared by adult tracks and (from phase 3) exam subjects ---

export const audienceEnum = pgEnum('audience', ['adult', 'student']);
export const questionStatusEnum = pgEnum('question_status', ['draft', 'approved', 'rejected']);

export const subjects = pgTable('subjects', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  shortName: text('short_name').notNull(),
  /** Shown under the name when choosing subjects, e.g. "SQL, Excel, pandas, dashboards". */
  blurb: text('blurb').notNull().default(''),
  audience: audienceEnum('audience').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

export const topics = pgTable('topics', {
  id: text('id').primaryKey(),
  subjectId: text('subject_id')
    .notNull()
    .references(() => subjects.id),
  name: text('name').notNull(),
  /** The short study note shown before a quiz that includes this topic. */
  notes: text('notes').notNull().default(''),
});

export interface QuestionOption {
  key: string;
  text: string;
}

export const questions = pgTable(
  'questions',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id),
    topicId: text('topic_id')
      .notNull()
      .references(() => topics.id),
    prompt: text('prompt').notNull(),
    options: jsonb('options').$type<QuestionOption[]>().notNull(),
    answerKey: text('answer_key').notNull(),
    explanation: text('explanation').notNull(),
    /** Only approved questions reach learners. */
    status: questionStatusEnum('status').notNull().default('draft'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index('questions_subject_status_idx').on(t.subjectId, t.status)],
);

export const userSubjects = pgTable(
  'user_subjects',
  {
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    subjectId: text('subject_id')
      .notNull()
      .references(() => subjects.id),
  },
  (t) => [primaryKey({ columns: [t.userId, t.subjectId] })],
);

// --- Quizzes ---

export const quizKindEnum = pgEnum('quiz_kind', ['daily', 'practice']);

export const quizzes = pgTable(
  'quizzes',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    kind: quizKindEnum('kind').notNull(),
    /** The learner's calendar day the quiz belongs to. */
    forDate: date('for_date').notNull(),
    durationSeconds: integer('duration_seconds').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    startedAt: timestamp('started_at', { withTimezone: true }),
    submittedAt: timestamp('submitted_at', { withTimezone: true }),
    correct: integer('correct'),
    total: integer('total').notNull(),
  },
  (t) => [
    uniqueIndex('quizzes_one_daily_per_day').on(t.userId, t.forDate).where(sql`${t.kind} = 'daily'`),
    index('quizzes_user_idx').on(t.userId, t.submittedAt),
  ],
);

export const quizItems = pgTable(
  'quiz_items',
  {
    quizId: uuid('quiz_id')
      .notNull()
      .references(() => quizzes.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    questionId: uuid('question_id')
      .notNull()
      .references(() => questions.id),
    chosenKey: text('chosen_key'),
    /** Set when the quiz is submitted; null until then. */
    correct: boolean('correct'),
    /** The right answer as it was at submission, so later edits to the question don't change past results. */
    answerKey: text('answer_key'),
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.quizId, t.position] }), index('quiz_items_question_idx').on(t.questionId)],
);
