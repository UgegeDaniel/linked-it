import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SCHEDULE } from '@linkedit/core';
import { reportHistory, weeklyReport } from './report-service.js';
import { setEmailSchedule } from './schedule-service.js';
import { addStudent, addTest, addUser, REPO } from './test-fixtures.js';

// The Saturday report (P2): the week is Saturday 12 to Friday 18 December 2026, sent Saturday 19th.
const SATURDAY = new Date('2026-12-19T08:30:00Z'); // 09:30 in Lagos

describe('weekly report', () => {
  let store: Store;

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
  });

  afterEach(() => vi.useRealTimers());

  it('gives the days Saturday to Friday, with scores, missed days and what is overdue', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-14', 62, 100); // Monday
    addTest(store, s.id, '2026-12-15', 58, 100);
    addTest(store, s.id, '2026-12-17', 66, 100); // Wednesday missed
    addTest(store, s.id, '2026-12-18', 70, 100);
    const r = weeklyReport(store, s, SATURDAY)!;
    expect(r).toMatchObject({ firstName: 'Tobi', from: '2026-12-12', to: '2026-12-18', of: 7, average: 64 });
    expect(r.days.map((d) => [d.letter, d.state, d.score])).toEqual([
      ['S', 'missed', null],
      ['S', 'missed', null],
      ['M', 'done', 62],
      ['T', 'done', 58],
      ['W', 'missed', null],
      ['T', 'done', 66],
      ['F', 'done', 70],
    ]);
    expect(r.done).toBe(4);
    expect(r.firstScore).toEqual({ day: 'Monday', score: 62 });
    expect(r.lastScore).toEqual({ day: 'Friday', score: 70 });
    expect(r.overdue).toEqual(['Wednesday']);
  });

  it('covers the 7 days before the chosen report day, even when opened later', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-10', 62, 100);
    setEmailSchedule(store, s.id, { ...DEFAULT_SCHEDULE, report: { hour: 10, day: 'wed' } }, s.id, SATURDAY);
    const wednesday = new Date('2026-12-16T09:05:00Z');
    const r = weeklyReport(store, s, wednesday)!;
    expect(r).toMatchObject({ from: '2026-12-09', to: '2026-12-15', done: 1 });
    expect(r.days.map((d) => d.letter).join('')).toBe('WTFSSMT');
    expect(weeklyReport(store, s, new Date('2026-12-18T09:00:00Z'))).toMatchObject({ from: '2026-12-09', to: '2026-12-15' });
  });

  it('shows the same Saturday-to-Friday week when the link is opened days later', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-14', 62, 100);
    addTest(store, s.id, '2026-12-18', 70, 100);
    const saturday = weeklyReport(store, s, SATURDAY)!;
    const tuesday = new Date('2026-12-22T10:00:00Z');
    vi.setSystemTime(tuesday);
    const later = weeklyReport(store, s, tuesday)!;
    expect(later).toMatchObject({ from: '2026-12-12', to: '2026-12-18', done: saturday.done, of: saturday.of, average: saturday.average });
    expect(later.days).toEqual(saturday.days);
    expect(later.overdue).toEqual(saturday.overdue);
    expect(reportHistory(store, s, tuesday)[0]!.from).toBe('2026-12-12');
  });

  it('leaves out weekend days for a student on school days, and days before they joined', () => {
    const s = addStudent(store, 'Amina Bello', { settings: { testDays: 'school' }, user: { onboardedAt: new Date('2026-12-16T08:00:00Z') } });
    addTest(store, s.id, '2026-12-17', 8);
    const r = weeklyReport(store, s, SATURDAY)!;
    expect(r.days.map((d) => d.state)).toEqual(['rest', 'rest', 'before', 'before', 'missed', 'done', 'missed']);
    expect(r.of).toBe(3);
  });

  it('has no report for a week without a test day', () => {
    const s = addStudent(store, 'Amina Bello', { user: { onboardedAt: new Date('2026-12-19T07:00:00Z') } });
    expect(weeklyReport(store, s, SATURDAY)).toBeNull();
  });

  it('compares each subject with the week before', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-08', 5, 10, { subject: 'Mathematics' });
    addTest(store, s.id, '2026-12-14', 8, 10, { subject: 'Mathematics', from: 11 });
    addTest(store, s.id, '2026-12-15', 6, 10, { subject: 'Physics' });
    addTest(store, s.id, '2026-12-09', 6, 10, { subject: 'Chemistry' });
    addTest(store, s.id, '2026-12-16', 6, 10, { subject: 'Chemistry', from: 11 });
    const r = weeklyReport(store, s, SATURDAY)!;
    expect(r.subjects).toEqual([
      { name: 'Maths', percent: 80, change: 30 },
      { name: 'Physics', percent: 60, change: null },
      { name: 'Chemistry', percent: 60, change: 0 },
    ]);
    expect(r.lastWeekAverage).toBe(55);
  });

  it('names the weakest topic to practise', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-14', 9, 10, { subject: 'Mathematics' });
    addTest(store, s.id, '2026-12-15', 2, 10, { subject: 'Chemistry' });
    expect(weeklyReport(store, s, SATURDAY)!.practise).toEqual({ topic: 'Chemistry basics', subject: 'Chemistry' });
  });

  it('tells the parent about changes to the test made this week', () => {
    const s = addStudent(store);
    const tutor = addUser(store, 'Emeka Bello');
    store.tutors.insert({
      userId: tutor.id,
      fullName: 'Mr Emeka Bello',
      phone: '',
      subjectIds: [],
      examIds: [],
      code: 'EB7K2Q',
      verifiedAt: null,
      createdAt: tutor.createdAt,
    });
    store.testChanges.insert({ id: 'c1', studentId: s.id, by: tutor.id, summary: '40 questions on school days', at: new Date('2026-12-16T10:00:00Z') });
    store.testChanges.insert({ id: 'c0', studentId: s.id, by: tutor.id, summary: '30 questions every day', at: new Date('2026-12-10T10:00:00Z') });
    const request = {
      studentId: s.id,
      questionsPerDay: 40,
      focusSubjectIds: [],
      reason: '',
      createdAt: new Date('2026-12-14T10:00:00Z'),
      decidedAt: new Date('2026-12-15T10:00:00Z'),
      decidedBy: null,
    };
    store.requests.insert({ ...request, id: 'r1', from: 'student', status: 'auto', applied: { questionsPerDay: 40, focusSubjectIds: [], testDays: 'every' } });
    store.requests.insert({ ...request, id: 'r2', from: 'student', status: 'superseded', applied: null });
    store.requests.insert({
      ...request,
      id: 'r3',
      from: 'parent',
      status: 'applied',
      applied: { questionsPerDay: 30, focusSubjectIds: ['physics'], testDays: 'every' },
    });
    expect(weeklyReport(store, s, SATURDAY)!.tutorUpdates).toEqual([
      'Tobi’s request applied: 40 questions every day',
      'Your change applied: 30 questions every day, more Physics',
      'Mr Emeka Bello changed Tobi’s test to 40 questions on school days',
    ]);
  });

  it('gives the last four weeks, newest first', () => {
    const s = addStudent(store);
    addTest(store, s.id, '2026-12-14', 8);
    addTest(store, s.id, '2026-12-07', 6);
    const h = reportHistory(store, s, SATURDAY);
    expect(h.map((w) => w.from)).toEqual(['2026-12-12', '2026-12-05', '2026-11-28', '2026-11-21']);
    expect(h[0]).toMatchObject({ done: 1, of: 7, average: 80 });
    expect(h[1]).toMatchObject({ done: 1, average: 60 });
    expect(h[2]).toMatchObject({ done: 0, average: null });
  });
});
