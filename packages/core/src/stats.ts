import { addDays } from './project.js';

/** The calendar day ('YYYY-MM-DD') of `at` in the learner's time zone. */
export function localDateKey(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get('year')}-${get('month')}-${get('day')}`;
}

/** Every day from `from` to `to`, both included; empty if `from` is after `to`. */
export function daysFrom(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** 'Thursday', for a 'YYYY-MM-DD' day. */
export function weekdayName(key: string): string {
  return new Date(`${key}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' });
}

/**
 * Days in a row with a finished daily quiz. Today counts once done; until then the streak
 * still stands if yesterday was done.
 */
export function streakDays(doneDays: readonly string[], today: string, isTestDay: (day: string) => boolean = () => true): number {
  const done = new Set(doneDays);
  // Days without a test (weekends, on school days only) neither break the streak nor add to it.
  const before = (day: string) => {
    let d = addDays(day, -1);
    for (let i = 0; i < 7 && !isTestDay(d) && !done.has(d); i++) d = addDays(d, -1);
    return d;
  };
  let day = done.has(today) ? today : before(today);
  let count = 0;
  while (done.has(day)) {
    count += 1;
    day = before(day);
  }
  return count;
}

export interface TopicAnswer {
  topicId: string;
  topicName: string;
  correct: boolean;
}

export interface TopicScore {
  topicId: string;
  topicName: string;
  percent: number;
  answered: number;
}

/** Topics worth practising: at least `minAnswers` answered and under `below` percent right, weakest first. */
export function focusTopics(
  answers: readonly TopicAnswer[],
  { minAnswers = 3, below = 70, limit = 3 }: { minAnswers?: number; below?: number; limit?: number } = {},
): TopicScore[] {
  const byTopic = new Map<string, { topicName: string; right: number; answered: number }>();
  for (const a of answers) {
    const t = byTopic.get(a.topicId) ?? { topicName: a.topicName, right: 0, answered: 0 };
    t.answered += 1;
    if (a.correct) t.right += 1;
    byTopic.set(a.topicId, t);
  }
  return [...byTopic.entries()]
    .map(([topicId, t]) => ({ topicId, topicName: t.topicName, percent: Math.round((t.right / t.answered) * 100), answered: t.answered }))
    .filter((t) => t.answered >= minAnswers && t.percent < below)
    .sort((a, b) => a.percent - b.percent || a.topicName.localeCompare(b.topicName))
    .slice(0, limit);
}
