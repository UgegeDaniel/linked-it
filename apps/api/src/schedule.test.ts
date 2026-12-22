import { DEFAULT_SCHEDULE } from '@linkedit/core';
import { MemorySheetClient, Store } from '@linkedit/store';
import { beforeEach, describe, expect, it } from 'vitest';
import { canEditOwnEmails, emailSchedule, isUnder18, minTestDays, setEmailSchedule, setMinTestDays } from './schedule-service.js';
import { addUser, REPO } from './test-fixtures.js';

const NOW = new Date('2026-12-22T10:00:00Z');

describe('email schedule', () => {
  let store: Store;
  beforeEach(async () => {
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
  });

  it('gives the defaults until someone changes them', () => {
    const ada = addUser(store, 'Ada Obi');
    expect(emailSchedule(store, ada.id)).toEqual({ ...DEFAULT_SCHEDULE, setBy: null });
  });

  it('keeps a change, with who made it', () => {
    const ada = addUser(store, 'Ada Obi');
    const schedule = {
      morning: { hour: 6, days: ['mon', 'wed'] as const },
      evening: { hour: 20, days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const },
      report: { hour: 10, day: 'wed' as const },
    };
    setEmailSchedule(
      store,
      ada.id,
      {
        morning: { ...schedule.morning, days: [...schedule.morning.days] },
        evening: { ...schedule.evening, days: [...schedule.evening.days] },
        report: schedule.report,
      },
      'tutor-1',
      NOW,
    );
    expect(emailSchedule(store, ada.id)).toEqual({
      morning: { hour: 6, days: ['mon', 'wed'] },
      evening: { hour: 20, days: [...DEFAULT_SCHEDULE.evening.days] },
      report: { hour: 10, day: 'wed' },
      setBy: 'tutor-1',
    });
    expect(store.emailTimes.rows).toMatchObject([{ userId: ada.id, morningDays: 'mon,wed', eveningDays: 'every', setBy: 'tutor-1' }]);
    setEmailSchedule(store, ada.id, DEFAULT_SCHEDULE, ada.id, NOW);
    expect(store.emailTimes.rows).toHaveLength(1);
  });
});

describe('minimum test days', () => {
  it('is 4 until the admin changes it', async () => {
    const store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    expect(minTestDays(store)).toBe(4);
    setMinTestDays(store, 5);
    setMinTestDays(store, 6);
    expect(minTestDays(store)).toBe(6);
    expect(store.config.rows).toEqual([{ key: 'MinTestDays', value: '6' }]);
  });
});

describe('who sets their own email times', () => {
  it('lets adults and students of 18 or more, not younger students', async () => {
    const store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    const adult = addUser(store, 'Ada Obi');
    const nineteen = addUser(store, 'Bola Ade', { ageBand: 'student', dateOfBirth: '2007-06-01' });
    const sixteen = addUser(store, 'Tobi Okafor', { ageBand: 'student', dateOfBirth: '2010-06-01' });
    const unknown = addUser(store, 'Chidi Eze', { ageBand: 'student', dateOfBirth: null });
    expect([adult, nineteen, sixteen, unknown].map((u) => isUnder18(u, NOW))).toEqual([false, false, true, true]);
    expect([adult, nineteen, sixteen, unknown].map((u) => canEditOwnEmails(u, NOW))).toEqual([true, true, false, false]);
  });
});
