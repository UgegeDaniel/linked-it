// The weekly project: a new one each Monday, milestones spread over Monday to Saturday, hand-in on Sunday.

export interface Milestone {
  task: string;
  /** The commit message that shows it's done. */
  commit: string;
  doneWhen: string;
}

export interface RubricItem {
  points: number;
  name: string;
  description: string;
}

/** The rubric item scored from milestone ticks rather than ticked by the learner. */
export const MILESTONES_ITEM = 'Milestones done';

/** Days are counted from Monday: 0 = Monday ... 6 = Sunday. */
export const HAND_IN_DAY = 6;

const DAY_MS = 24 * 60 * 60 * 1000;

function utcDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y!, m! - 1, d!));
}

function keyOf(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** The Monday of the week holding `dateKey` ('YYYY-MM-DD'). */
export function weekStart(dateKey: string): string {
  const d = utcDate(dateKey);
  const fromMonday = (d.getUTCDay() + 6) % 7;
  return keyOf(new Date(d.getTime() - fromMonday * DAY_MS));
}

/** The date `days` after `dateKey`. */
export function addDays(dateKey: string, days: number): string {
  return keyOf(new Date(utcDate(dateKey).getTime() + days * DAY_MS));
}

/** Which day of its week `dateKey` is, counted from 0 = Monday. */
export function dayOfWeek(dateKey: string): number {
  return (utcDate(dateKey).getUTCDay() + 6) % 7;
}

/** Whole weeks between two Mondays; used to rotate through a learner's subjects. */
export function weekNumber(mondayKey: string): number {
  return Math.round(utcDate(mondayKey).getTime() / (7 * DAY_MS));
}

/** The day (0 = Monday ... 5 = Saturday) milestone `i` of `total` is planned for: spread evenly, earliest first. */
export function plannedDay(i: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(5, Math.floor((i * 6) / total));
}

/** Milestones planned before `today` (0-6) and not done. */
export function behindPlan(done: ReadonlySet<number>, total: number, today: number): number {
  let n = 0;
  for (let i = 0; i < total; i++) if (!done.has(i) && plannedDay(i, total) < today) n += 1;
  return n;
}

/**
 * Score out of the rubric's total: the milestones item earns its points in proportion to milestones
 * done; every other item earns its points if the learner ticked it.
 */
export function projectScore(rubric: RubricItem[], doneCount: number, total: number, ticked: ReadonlySet<string>): number {
  let score = 0;
  for (const item of rubric) {
    if (item.name === MILESTONES_ITEM) score += total ? Math.round((item.points * doneCount) / total) : 0;
    else if (ticked.has(item.name)) score += item.points;
  }
  return score;
}

export type Grade = 'Distinction' | 'Merit' | 'Pass' | 'Not yet';

export function grade(score: number): Grade {
  return score >= 90 ? 'Distinction' : score >= 75 ? 'Merit' : score >= 60 ? 'Pass' : 'Not yet';
}

/**
 * This week's project: subjects take turns week by week, and within the subject the learner gets the
 * first project they haven't had. If they've had them all, the turn moves on to the next subject; if
 * they've had every project, the oldest comes round again.
 */
export function pickProject<P extends { id: string; subjectId: string }>(
  projects: P[],
  subjectIds: string[],
  week: number,
  pastIds: string[],
): P | null {
  const mine = subjectIds.filter((s) => projects.some((p) => p.subjectId === s));
  if (!mine.length) return null;
  const had = new Set(pastIds);
  for (let k = 0; k < mine.length; k++) {
    const subject = mine[(week + k) % mine.length];
    const fresh = projects.find((p) => p.subjectId === subject && !had.has(p.id));
    if (fresh) return fresh;
  }
  const candidates = projects.filter((p) => mine.includes(p.subjectId));
  // Every project done: the one done longest ago (earliest in pastIds) comes round again.
  return [...candidates].sort((a, b) => pastIds.lastIndexOf(a.id) - pastIds.lastIndexOf(b.id))[0] ?? null;
}
