import {
  addDays,
  behindPlan,
  dayOfWeek,
  grade,
  HAND_IN_DAY,
  MILESTONES_ITEM,
  pickProject,
  plannedDay,
  projectScore,
  weekNumber,
  weekStart,
} from '@linkedit/core';
import type { LearnerProject, Store } from '@linkedit/store';
import { learnerSettings, todayKey } from './quiz-service.js';

// Screens 10-12: this week's project, its milestones, hand-in with a self-scored rubric, and a post draft.

export class ProjectError extends Error {
  constructor(
    readonly code: 'not_found' | 'handed_in' | 'week_over' | 'bad_milestone' | 'not_handed_in',
    readonly status: number,
  ) {
    super(code);
  }
}

function own(store: Store, userId: string, id: string): LearnerProject {
  const p = store.projects.rows.find((x) => x.id === id && x.userId === userId);
  if (!p) throw new ProjectError('not_found', 404);
  return p;
}

/** The view of a week's project the screens need. */
export function projectView(p: LearnerProject, todayDate: string) {
  const total = p.spec.milestones.length;
  const done = new Set(p.done);
  const sameWeek = weekStart(todayDate) === p.weekStart;
  // Past weeks count as fully elapsed; future can't happen.
  const today = sameWeek ? dayOfWeek(todayDate) : 7;
  const ticked = new Set(p.ticked);
  const score = p.score ?? projectScore(p.spec.rubric, done.size, total, ticked);
  const maxScore = p.spec.rubric.reduce((n, r) => n + r.points, 0);
  return {
    id: p.id,
    projectId: p.projectId,
    title: p.spec.title,
    subjectId: p.spec.subjectId,
    subjectName: p.spec.subjectName,
    brief: p.spec.brief,
    weekStart: p.weekStart,
    weekEnd: addDays(p.weekStart, HAND_IN_DAY),
    /** 0 = Monday ... 6 = Sunday; 7 once the week is over. */
    today,
    milestones: p.spec.milestones.map((m, i) => ({ index: i, ...m, day: plannedDay(i, total), done: done.has(i), spice: /^spice\b/i.test(m.task) })),
    doneCount: done.size,
    total,
    behind: behindPlan(done, total, Math.min(today, HAND_IN_DAY)),
    rubric: p.spec.rubric.map((r) => ({ ...r, auto: r.name === MILESTONES_ITEM, ticked: r.name === MILESTONES_ITEM || ticked.has(r.name) })),
    link: p.link,
    score,
    maxScore,
    // Graded on the percentage, so a rubric that doesn't total 100 is graded fairly.
    grade: grade(Math.round((score * 100) / Math.max(maxScore, 1))),
    handedInAt: p.handedInAt,
    canHandIn: !p.handedInAt && sameWeek,
  };
}

export type ProjectView = ReturnType<typeof projectView>;

/** This week's project, set up on the first visit of the week. Null if no project fits the learner's subjects. */
export function currentProject(store: Store, userId: string, now: Date): LearnerProject | null {
  const today = todayKey(store, userId, now);
  const monday = weekStart(today);
  const existing = store.projects.rows.find((p) => p.userId === userId && p.weekStart === monday);
  if (existing) return existing;
  const { settings } = learnerSettings(store, userId);
  if (!settings) return null;
  const past = store.projects.rows
    .filter((p) => p.userId === userId)
    .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
    .map((p) => p.projectId);
  const spec = pickProject(store.content.projects, settings.subjectIds, weekNumber(monday), past);
  if (!spec) return null;
  const project: LearnerProject = {
    id: store.newId(),
    userId,
    projectId: spec.id,
    weekStart: monday,
    spec: structuredClone(spec),
    done: [],
    ticked: [],
    link: null,
    score: null,
    handedInAt: null,
    createdAt: now,
  };
  store.projects.insert(project);
  return project;
}

export function getProject(store: Store, userId: string, now: Date) {
  const today = todayKey(store, userId, now);
  const current = currentProject(store, userId, now);
  const past = store.projects.rows
    .filter((p) => p.userId === userId && p !== current)
    .sort((a, b) => b.weekStart.localeCompare(a.weekStart))
    .slice(0, 12)
    .map((p) => {
      const v = projectView(p, today);
      return { id: v.id, title: v.title, subjectName: v.subjectName, weekStart: v.weekStart, handedIn: !!v.handedInAt, score: v.score, grade: v.grade };
    });
  return { project: current ? projectView(current, today) : null, past };
}

function editable(store: Store, p: LearnerProject, now: Date) {
  if (p.handedInAt) throw new ProjectError('handed_in', 409);
  if (weekStart(todayKey(store, p.userId, now)) !== p.weekStart) throw new ProjectError('week_over', 409);
}

export function setMilestone(store: Store, userId: string, id: string, index: number, done: boolean, now: Date) {
  const p = own(store, userId, id);
  editable(store, p, now);
  if (!Number.isInteger(index) || index < 0 || index >= p.spec.milestones.length) throw new ProjectError('bad_milestone', 400);
  const set = new Set(p.done);
  if (done) set.add(index);
  else set.delete(index);
  p.done = [...set].sort((a, b) => a - b);
  store.projects.save(p);
  return projectView(p, todayKey(store, userId, now));
}

export function handIn(store: Store, userId: string, id: string, input: { link: string; ticked: string[] }, now: Date) {
  const p = own(store, userId, id);
  editable(store, p, now);
  // Only real rubric items, never the milestones item, which comes from the ticks.
  const names = new Set(p.spec.rubric.filter((r) => r.name !== MILESTONES_ITEM).map((r) => r.name));
  p.ticked = [...new Set(input.ticked)].filter((t) => names.has(t));
  p.link = input.link;
  p.score = projectScore(p.spec.rubric, p.done.length, p.spec.milestones.length, new Set(p.ticked));
  p.handedInAt = now;
  store.projects.save(p);
  const view = projectView(p, todayKey(store, userId, now));
  return { project: view, post: draftPost(view) };
}

const HASHTAGS: Record<string, string> = {
  'data-analysis': '#DataAnalysis #SQL',
  'web-development': '#WebDevelopment #JavaScript',
  'full-stack-web-development': '#WebDevelopment #JavaScript',
  'credit-risk-analysis': '#CreditRisk #Finance',
  'credit-risk': '#CreditRisk #Finance',
};

/** A first draft of the LinkedIn post. The learner edits it; nothing is posted without them. */
export function draftPost(v: ProjectView): string {
  const title = v.title.replace(/^lab\s+\w+:\s*/i, '');
  const goal = v.brief.match(/^goal:\s*([^\n]+?\.)/i)?.[1];
  const highlights = v.milestones
    .filter((m) => m.done)
    .slice(-3)
    .map((m) => `- ${m.task.replace(/^spice:\s*/i, '').replace(/`/g, '').split(/\.\s/)[0]}`);
  return [
    `This week I finished a ${v.subjectName} project: ${title}.`,
    goal ? `\nThe goal: ${goal.charAt(0).toLowerCase()}${goal.slice(1)}` : '',
    highlights.length ? `\nWhat I built:\n${highlights.join('\n')}` : '',
    v.link ? `\nCode: ${v.link.replace(/^https?:\/\//, '')}` : '',
    `\n${[HASHTAGS[v.subjectId], '#LearningInPublic'].filter(Boolean).join(' ')}`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function projectPost(store: Store, userId: string, id: string, now: Date) {
  const p = own(store, userId, id);
  if (!p.handedInAt) throw new ProjectError('not_handed_in', 409);
  const view = projectView(p, todayKey(store, userId, now));
  return { project: view, post: draftPost(view) };
}

/** The Today card's summary of this week's project. */
export function projectSummary(store: Store, userId: string, now: Date) {
  const p = currentProject(store, userId, now);
  if (!p) return null;
  const v = projectView(p, todayKey(store, userId, now));
  const days = Array.from({ length: 6 }, (_, d) => {
    const ms = v.milestones.filter((m) => m.day === d);
    return { planned: ms.length, done: ms.filter((m) => m.done).length };
  });
  return { id: v.id, title: v.title, subjectName: v.subjectName, today: v.today, days, doneCount: v.doneCount, total: v.total, behind: v.behind, handedIn: !!v.handedInAt, score: v.score, grade: v.grade };
}
