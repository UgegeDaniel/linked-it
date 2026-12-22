import { emailPalette, isTestDay, localDateKey, weekdayOf } from '@linkedit/core';
import type { SendRecord, Store, User } from '@linkedit/store';
import type { Config } from './config.js';
import { reportLinkToken, stopToken } from './email-links.js';
import type { Mailer } from './mailer.js';
import { emailKey, parentLinkToken } from './parent-link.js';
import { DEFAULT_TZ, learnerSettings } from './quiz-service.js';
import { weeklyReport } from './report-service.js';
import { emailSchedule } from './schedule-service.js';
import { eveningEmail, morningEmail, reportEmail } from './scheduled-emails.js';
import { currentSetup } from './tutor-service.js';
import type { Email } from './mailer.js';

// Sends the weekly report and the daily reminders on each person's chosen days and hours, in their own time zone.
// Every send is recorded in App Sends once Gmail has taken it, so a restart never sends one twice.

export interface SchedulerDeps {
  store: Store;
  mailer: Mailer;
  config: Config;
  log: (msg: string) => void;
}

type Kind = 'report' | 'morning' | 'evening';

/** Hours after the chosen one that an email may still go, so a server that was down catches up. The day ends at midnight. */
const WINDOW_HOURS: Record<Kind, number> = { report: 12, morning: 3, evening: 3 };
const PER_RUN = 100;
/** Gmail takes about 500 a day from one account; the rest is kept for parent approval emails. */
const PER_DAY = 350;
const ATTEMPTS = 3;
const KEEP_DAYS = 35;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Failed attempts per email today, in memory: a restart may try a few more times, which is fine. */
const attempts = new WeakMap<Store, Map<string, number>>();

function localMinutes(now: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
  const n = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return n('hour') * 60 + n('minute');
}

const and = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));

interface Due {
  kind: Kind;
  user: User;
  forDate: string;
  build: () => Email | null;
}

/** People who take a daily test: adults, and students whose account is open, who finished sign-up. */
function isLearner(store: Store, u: User): boolean {
  if (!u.onboardedAt) return false;
  if (u.ageBand === 'adult') return true;
  if (u.ageBand !== 'student') return false;
  const s = store.students.rows.find((x) => x.userId === u.id);
  return !!s && (!s.consentNeeded || s.approvedAt !== null);
}

function findDue(deps: SchedulerDeps, now: Date): Due[] {
  const { store } = deps;
  const sent = new Set(store.sends.rows.map((r) => `${r.kind}:${r.userId}:${r.forDate}`));
  const due: Due[] = [];
  for (const user of store.users.rows) {
    // One bad record (a hand-edited time zone, say) must not hold up everyone else's emails.
    try {
      due.push(...dueFor(deps, user, now, sent));
    } catch (err) {
      deps.log(`Scheduled emails skipped one account: ${(err as Error).name}`);
    }
  }
  const order: Kind[] = ['report', 'morning', 'evening'];
  return due.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
}

const MIN_DAYS_BETWEEN_REPORTS = 4;

/** After a report day moves, the parent doesn't get a second report a day or two after the last. */
function reportedRecently(store: Store, userId: string, today: string): boolean {
  const todayMs = Date.parse(`${today}T00:00:00Z`);
  return store.sends.rows.some((r) => {
    if (r.kind !== 'report' || r.userId !== userId) return false;
    const gap = (todayMs - Date.parse(`${r.forDate}T00:00:00Z`)) / DAY_MS;
    return gap > 0 && gap < MIN_DAYS_BETWEEN_REPORTS;
  });
}

function dueFor(deps: SchedulerDeps, user: User, now: Date, sent: Set<string>): Due[] {
  const { store, config } = deps;
  const secret = config.SESSION_SECRET;
  const app = config.APP_URL.replace(/\/$/, '');
  const due: Due[] = [];
  if (!isLearner(store, user)) return due;
  const settings = learnerSettings(store, user.id).settings;
  if (!settings) return due;
  const tz = settings.timeZone || DEFAULT_TZ;
  const today = localDateKey(now, tz);
  const minutes = localMinutes(now, tz);
  const schedule = emailSchedule(store, user.id);
  const weekday = weekdayOf(today);
  const open = (kind: Kind) => {
    const hour = schedule[kind].hour;
    const onDay = kind === 'report' ? schedule.report.day === weekday : schedule[kind].days.includes(weekday);
    const inWindow = minutes >= hour * 60 && minutes < Math.min(hour + WINDOW_HOURS[kind], 24) * 60;
    return onDay && inWindow && !sent.has(`${kind}:${user.id}:${today}`);
  };
  const palette = emailPalette(settings.theme);
  const student = user.ageBand === 'student' ? store.students.rows.find((s) => s.userId === user.id) : undefined;

  if (student?.parentEmail && student.approvedAt && open('report') && !reportedRecently(store, user.id, today)) {
    const parentEmail = student.parentEmail;
    const stopped = store.sends.rows.some((r) => r.kind === 'report-stopped' && r.userId === user.id && r.key === emailKey(secret, parentEmail));
    if (!stopped) {
      due.push({
        kind: 'report',
        user,
        forDate: today,
        build: () => {
          const report = weeklyReport(store, user, now);
          if (!report) return null;
          return reportEmail(
            report,
            parentEmail,
            {
              change: `${app}/parent/${parentLinkToken(secret, user.id, parentEmail, now)}`,
              full: `${app}/report/${reportLinkToken(secret, user.id, parentEmail, now)}`,
              stop: `${app}/stop/${stopToken(secret, 'report', user.id, parentEmail)}`,
            },
            palette,
          );
        },
      });
    }
  }

  if (!isTestDay(today, settings.testDays)) return due;
  const noun = student ? 'test' : 'quiz';
  const links = (kind: Kind) => ({ start: `${app}/today`, stop: `${app}/stop/${stopToken(secret, kind, user.id)}` });
  if (settings.morningReminder && open('morning')) {
    due.push({
      kind: 'morning',
      user,
      forDate: today,
      build: () => {
        if (student) {
          const setup = currentSetup(store, user.id);
          const what = `${setup.questionsPerDay} questions in ${setup.questionsPerDay} minutes: ${and(setup.split.map((s) => s.shortName))}`;
          return morningEmail(user.email, user.name, noun, what, links('morning'), palette);
        }
        return morningEmail(
          user.email,
          user.name,
          noun,
          `${settings.questionsPerDay} questions, about ${settings.questionsPerDay} minutes`,
          links('morning'),
          palette,
        );
      },
    });
  }
  const doneToday = store.quizzes.rows.some((q) => q.userId === user.id && q.kind === 'daily' && q.forDate === today && q.submittedAt);
  if (settings.eveningNudge && !doneToday && open('evening')) {
    due.push({ kind: 'evening', user, forDate: today, build: () => eveningEmail(user.email, user.name, noun, links('evening'), palette) });
  }
  return due;
}

/** Drops records older than 35 days, except a parent's choice to stop the report. */
function prune(store: Store, now: Date) {
  const cutoff = now.getTime() - KEEP_DAYS * DAY_MS;
  const old = (r: SendRecord) => r.kind !== 'report-stopped' && r.at.getTime() < cutoff;
  if (store.sends.rows.some(old)) store.sends.remove(old);
}

/** Stores with a run under way: the timer and the admin's button never run at the same time, so nothing goes twice. */
const running = new WeakSet<Store>();

export async function runDueEmails(deps: SchedulerDeps, now: Date): Promise<{ sent: number; failed: number }> {
  if (running.has(deps.store)) return { sent: 0, failed: 0 };
  running.add(deps.store);
  try {
    return await sendDue(deps, now);
  } finally {
    running.delete(deps.store);
  }
}

async function sendDue(deps: SchedulerDeps, now: Date): Promise<{ sent: number; failed: number }> {
  const { store, mailer, log } = deps;
  prune(store, now);
  const day = now.toISOString().slice(0, 10);
  const sentToday = store.sends.rows.filter((r) => r.kind !== 'report-stopped' && r.at.toISOString().slice(0, 10) === day).length;
  let budget = Math.min(PER_RUN, PER_DAY - sentToday);
  const tries = attempts.get(store) ?? new Map<string, number>();
  attempts.set(store, tries);
  for (const key of tries.keys()) if (!key.endsWith(`:${day}`)) tries.delete(key);

  let sent = 0;
  let failed = 0;
  for (const item of findDue(deps, now)) {
    if (budget <= 0) break;
    const key = `${item.kind}:${item.user.id}:${item.forDate}:${day}`;
    if ((tries.get(key) ?? 0) >= ATTEMPTS) continue;
    try {
      const email = item.build();
      if (!email) continue;
      await mailer.send(email);
    } catch (err) {
      failed += 1;
      tries.set(key, (tries.get(key) ?? 0) + 1);
      // No address in the log: only what kind of email failed and the mail server's error code.
      log(`Scheduled ${item.kind} email failed (attempt ${tries.get(key)} of ${ATTEMPTS}): ${(err as { code?: string }).code ?? 'error'}`);
      continue;
    }
    store.sends.insert({ kind: item.kind, userId: item.user.id, forDate: item.forDate, key: '', at: now });
    await store.flush();
    sent += 1;
    budget -= 1;
  }
  return { sent, failed };
}

/** Runs now and then every `everyMs`, one run at a time. Returns a function that stops it. */
export function startScheduler(deps: SchedulerDeps, everyMs = 5 * 60_000): () => void {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const { sent, failed } = await runDueEmails(deps, new Date());
      if (sent || failed) deps.log(`Scheduled emails: ${sent} sent, ${failed} failed`);
    } catch (err) {
      deps.log(`Scheduled emails stopped with an error: ${(err as Error).message}`);
    } finally {
      running = false;
    }
  };
  void tick();
  const timer = setInterval(() => void tick(), everyMs);
  timer.unref();
  return () => clearInterval(timer);
}
