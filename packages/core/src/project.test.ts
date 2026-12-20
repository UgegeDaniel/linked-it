import { describe, expect, it } from 'vitest';
import { addDays, behindPlan, dayOfWeek, grade, pickProject, plannedDay, projectScore, weekNumber, weekStart } from './project.js';

const rubric = [
  { points: 60, name: 'Milestones done', description: '' },
  { points: 10, name: 'Commit habits', description: '' },
  { points: 10, name: 'README', description: '' },
  { points: 10, name: 'Spice step', description: '' },
  { points: 10, name: 'Working result', description: '' },
];

describe('weeks', () => {
  it('finds the Monday of any day, Sunday included', () => {
    expect(weekStart('2026-12-14')).toBe('2026-12-14'); // Monday
    expect(weekStart('2026-12-19')).toBe('2026-12-14'); // Saturday
    expect(weekStart('2026-12-20')).toBe('2026-12-14'); // Sunday
    expect(weekStart('2026-12-21')).toBe('2026-12-21');
  });

  it('counts days from Monday and across month ends', () => {
    expect(dayOfWeek('2026-12-14')).toBe(0);
    expect(dayOfWeek('2026-12-20')).toBe(6);
    expect(addDays('2026-12-28', 6)).toBe('2027-01-03');
    expect(weekNumber('2026-12-21') - weekNumber('2026-12-14')).toBe(1);
  });
});

describe('milestone plan', () => {
  it('spreads milestones from Monday to Saturday, never Sunday', () => {
    const days = Array.from({ length: 9 }, (_, i) => plannedDay(i, 9));
    expect(days[0]).toBe(0);
    expect(days[8]).toBe(5);
    expect(days.every((d, i) => i === 0 || d >= days[i - 1]!)).toBe(true);
    expect(Array.from({ length: 3 }, (_, i) => plannedDay(i, 3))).toEqual([0, 2, 4]);
  });

  it('counts undone milestones planned before today as behind', () => {
    // 6 milestones: one a day Monday to Saturday. On Thursday (3), Mon-Wed are due.
    expect(behindPlan(new Set([0]), 6, 3)).toBe(2);
    expect(behindPlan(new Set([0, 1, 2]), 6, 3)).toBe(0);
    expect(behindPlan(new Set(), 6, 0)).toBe(0);
  });
});

describe('score', () => {
  it('scores milestones in proportion and ticked items in full', () => {
    expect(projectScore(rubric, 8, 9, new Set(['Commit habits', 'README', 'Working result']))).toBe(83);
    expect(projectScore(rubric, 9, 9, new Set(rubric.map((r) => r.name)))).toBe(100);
    expect(projectScore(rubric, 0, 0, new Set())).toBe(0);
  });

  it('does not let a learner tick the milestones item for themselves', () => {
    expect(projectScore(rubric, 0, 9, new Set(['Milestones done']))).toBe(0);
  });

  it('grades at 90, 75 and 60', () => {
    expect([grade(90), grade(89), grade(75), grade(60), grade(59)]).toEqual(['Distinction', 'Merit', 'Merit', 'Pass', 'Not yet']);
  });
});

describe('pickProject', () => {
  const projects = [
    { id: 'D1', subjectId: 'data' },
    { id: 'D2', subjectId: 'data' },
    { id: 'W1', subjectId: 'web' },
  ];

  it('takes subjects in turn, week by week', () => {
    expect(pickProject(projects, ['data', 'web'], 0, [])?.id).toBe('D1');
    expect(pickProject(projects, ['data', 'web'], 1, ['D1'])?.id).toBe('W1');
    expect(pickProject(projects, ['data', 'web'], 2, ['D1', 'W1'])?.id).toBe('D2');
  });

  it('moves to another subject when this one has nothing new', () => {
    expect(pickProject(projects, ['data', 'web'], 1, ['W1'])?.id).toBe('D1');
  });

  it('repeats the project done longest ago once all are done', () => {
    expect(pickProject(projects, ['data'], 0, ['D2', 'D1'])?.id).toBe('D2');
  });

  it('gives nothing when no project matches the learner’s subjects', () => {
    expect(pickProject(projects, ['credit-risk'], 0, [])).toBeNull();
  });
});
