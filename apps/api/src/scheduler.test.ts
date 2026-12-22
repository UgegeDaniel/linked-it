import { DEFAULT_SCHEDULE } from '@linkedit/core';
import { MemorySheetClient, Store } from '@linkedit/store';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config.js';
import { MemoryMailer } from './mailer.js';
import { emailKey } from './parent-link.js';
import { setEmailSchedule } from './schedule-service.js';
import { runDueEmails } from './scheduler.js';
import { addSettings, addStudent, addTest, addUser, REPO } from './test-fixtures.js';

const config = loadConfig({
  NODE_ENV: 'test',
  SHEET_ID: 'test-sheet',
  SESSION_SECRET: 'x'.repeat(32),
  GOOGLE_CLIENT_ID: 'test-client',
  GOOGLE_CLIENT_SECRET: 'test-secret',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/auth/google/callback',
});

// Lagos is UTC+1; New York is UTC-5 in December.
const at = (iso: string) => new Date(iso);
const SATURDAY_0905 = at('2026-12-19T08:05:00Z');
const THURSDAY = (lagosTime: string) => at(`2026-12-17T${lagosTime}:00+01:00`);

describe('scheduled emails', () => {
  let store: Store;
  let mailer: MemoryMailer;
  const logs: string[] = [];
  const run = (now: Date) => runDueEmails({ store, mailer, config, log: (m) => logs.push(m) }, now);
  const sentTo = (to: string) => mailer.sent.filter((e) => e.to === to);

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(SATURDAY_0905);
    store = new Store(new MemorySheetClient({ Repo: REPO }), { minWriteGapMs: 0 });
    await store.open();
    mailer = new MemoryMailer();
    logs.length = 0;
  });

  afterEach(() => vi.useRealTimers());

  describe('the Saturday report', () => {
    it('goes to the parent once, at 9:00 on Saturday', async () => {
      const s = addStudent(store, 'Tobi Okafor', { settings: { morningReminder: false, eveningNudge: false } });
      addTest(store, s.id, '2026-12-14', 7);
      expect(await run(at('2026-12-19T07:55:00Z'))).toEqual({ sent: 0, failed: 0 });
      expect(await run(SATURDAY_0905)).toEqual({ sent: 1, failed: 0 });
      expect(mailer.sent).toHaveLength(1);
      expect(mailer.sent[0]).toMatchObject({ to: 'ngozi@example.test', subject: 'Tobi’s week: 1 test, 70% average' });
      expect(mailer.sent[0]!.text).toMatch(/\/report\/\S+/);
      expect(mailer.sent[0]!.text).toMatch(/\/parent\/\S+/);
      expect(store.sends.rows).toMatchObject([{ kind: 'report', userId: s.id, forDate: '2026-12-19' }]);
      expect(await run(at('2026-12-19T10:00:00Z'))).toEqual({ sent: 0, failed: 0 });
    });

    it('skips students without an approved parent', async () => {
      addStudent(store, 'Amina Bello', { approved: false, settings: { morningReminder: false, eveningNudge: false } });
      addStudent(store, 'Chidi Eze', { parentEmail: null, settings: { morningReminder: false, eveningNudge: false } });
      expect(await run(SATURDAY_0905)).toEqual({ sent: 0, failed: 0 });
    });

    it('stops for a parent who asked, and starts again for a new parent', async () => {
      const s = addStudent(store, 'Tobi Okafor', { settings: { morningReminder: false, eveningNudge: false } });
      store.sends.insert({
        kind: 'report-stopped',
        userId: s.id,
        forDate: '2026-12-18',
        key: emailKey(config.SESSION_SECRET, 'ngozi@example.test'),
        at: at('2026-12-18T10:00:00Z'),
      });
      expect(await run(SATURDAY_0905)).toEqual({ sent: 0, failed: 0 });
      store.students.rows.find((x) => x.userId === s.id)!.parentEmail = 'emeka@example.test';
      expect(await run(SATURDAY_0905)).toEqual({ sent: 1, failed: 0 });
      expect(mailer.sent[0]!.to).toBe('emeka@example.test');
    });
  });

  describe('reminders', () => {
    beforeEach(() => vi.setSystemTime(THURSDAY('06:00')));

    it('sends the morning reminder from 7:00 to learners who want it', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      const quiet = addUser(store, 'Bola Ade');
      addSettings(store, quiet.id, { morningReminder: false });
      addStudent(store, 'Tobi Okafor');
      addStudent(store, 'Amina Bello', { approved: false });
      addUser(store, 'Emeka Bello', { role: 'tutor', ageBand: null });

      expect((await run(THURSDAY('06:59'))).sent).toBe(0);
      expect((await run(THURSDAY('07:01'))).sent).toBe(2);
      expect(sentTo('ada@example.test')[0]).toMatchObject({ subject: 'Today’s quiz is ready' });
      expect(sentTo('ada@example.test')[0]!.text).toContain('60 questions, about 60 minutes');
      expect(sentTo('tobi@example.test')[0]).toMatchObject({ subject: 'Today’s test is ready' });
      expect(sentTo('tobi@example.test')[0]!.text).toContain('60 questions in 60 minutes: ');
      expect((await run(THURSDAY('08:00'))).sent).toBe(0);
    });

    it("doesn't send a morning reminder after 10:00", async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id, { eveningNudge: false });
      expect((await run(THURSDAY('10:01'))).sent).toBe(0);
    });

    it('nudges in the evening only those who haven’t done today’s test', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id, { morningReminder: false });
      const done = addUser(store, 'Bola Ade');
      addSettings(store, done.id, { morningReminder: false });
      addTest(store, done.id, '2026-12-17', 8);
      expect((await run(THURSDAY('19:05'))).sent).toBe(1);
      expect(mailer.sent[0]).toMatchObject({ to: 'ada@example.test', subject: 'Today’s quiz is still waiting' });
      expect((await run(THURSDAY('21:01'))).sent).toBe(0);
    });

    it('sends nothing on a weekend to a student on school days', async () => {
      addStudent(store, 'Tobi Okafor', { parentEmail: null, settings: { testDays: 'school' } });
      expect((await run(at('2026-12-19T06:01:00Z'))).sent).toBe(0);
    });

    it('uses the hour the learner chose, for 3 hours', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id, { eveningNudge: false });
      setEmailSchedule(store, ada.id, { ...DEFAULT_SCHEDULE, morning: { hour: 6, days: [...DEFAULT_SCHEDULE.morning.days] } }, ada.id, THURSDAY('05:00'));
      expect((await run(THURSDAY('09:05'))).sent).toBe(0);
      expect((await run(THURSDAY('05:59'))).sent).toBe(0);
      expect((await run(THURSDAY('06:05'))).sent).toBe(1);
    });

    it('skips a reminder on a day the learner didn’t choose', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id, { eveningNudge: false });
      setEmailSchedule(store, ada.id, { ...DEFAULT_SCHEDULE, morning: { hour: 7, days: ['mon', 'tue'] } }, ada.id, THURSDAY('05:00'));
      expect((await run(THURSDAY('07:01'))).sent).toBe(0);
    });

    it('sends the report on the day and hour chosen for it', async () => {
      const s = addStudent(store, 'Tobi Okafor', { settings: { morningReminder: false, eveningNudge: false } });
      addTest(store, s.id, '2026-12-14', 7);
      setEmailSchedule(store, s.id, { ...DEFAULT_SCHEDULE, report: { hour: 10, day: 'wed' } }, s.id, THURSDAY('05:00'));
      expect((await run(at('2026-12-19T08:05:00Z'))).sent).toBe(0); // Saturday
      expect((await run(at('2026-12-16T08:05:00Z'))).sent).toBe(0); // Wednesday 09:05
      expect((await run(at('2026-12-16T09:05:00Z'))).sent).toBe(1); // Wednesday 10:05
    });

    it('waits at least 4 days between reports when the report day moves', async () => {
      const s = addStudent(store, 'Tobi Okafor', { settings: { morningReminder: false, eveningNudge: false } });
      addTest(store, s.id, '2026-12-14', 7);
      addTest(store, s.id, '2026-12-22', 6);
      addTest(store, s.id, '2026-12-28', 8);
      expect(await run(SATURDAY_0905)).toEqual({ sent: 1, failed: 0 });
      const sun = { ...DEFAULT_SCHEDULE, report: { hour: 9, day: 'sun' as const } };
      setEmailSchedule(store, s.id, sun, s.id, SATURDAY_0905);
      expect(await run(at('2026-12-20T08:05:00Z'))).toEqual({ sent: 0, failed: 0 });
      expect(await run(at('2026-12-27T08:05:00Z'))).toEqual({ sent: 1, failed: 0 });
      const wed = { ...DEFAULT_SCHEDULE, report: { hour: 9, day: 'wed' as const } };
      setEmailSchedule(store, s.id, wed, s.id, at('2026-12-27T08:05:00Z'));
      expect(await run(at('2026-12-30T08:05:00Z'))).toEqual({ sent: 0, failed: 0 });
      const thu = { ...DEFAULT_SCHEDULE, report: { hour: 9, day: 'thu' as const } };
      setEmailSchedule(store, s.id, thu, s.id, at('2026-12-30T08:05:00Z'));
      expect(await run(at('2026-12-31T08:05:00Z'))).toEqual({ sent: 1, failed: 0 });
    });

    it('uses the learner’s own time zone', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id, { timeZone: 'America/New_York', eveningNudge: false });
      expect((await run(at('2026-12-17T06:01:00Z'))).sent).toBe(0);
      expect((await run(at('2026-12-17T12:01:00Z'))).sent).toBe(1);
    });
  });

  describe('when things go wrong', () => {
    beforeEach(() => vi.setSystemTime(THURSDAY('07:01')));

    it('tries a failed email again on the next run, three times at most', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      for (let i = 0; i < 3; i++) {
        mailer.failNext = true;
        expect(await run(THURSDAY(`07:0${i + 1}`))).toEqual({ sent: 0, failed: 1 });
      }
      expect(store.sends.rows).toEqual([]);
      expect(await run(THURSDAY('07:10'))).toEqual({ sent: 0, failed: 0 });
      expect(logs.join('\n')).not.toContain('ada@example.test');
    });

    it('never sends twice when the timer and the admin button run at once', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      const [a, b] = await Promise.all([run(THURSDAY('07:01')), run(THURSDAY('07:01'))]);
      expect(a.sent + b.sent).toBe(1);
      expect(mailer.sent).toHaveLength(1);
    });

    it('keeps sending to everyone else when one record is broken', async () => {
      const bad = addUser(store, 'Bola Ade');
      addSettings(store, bad.id, { timeZone: 'Not/AZone' });
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      const result = await run(THURSDAY('07:01'));
      expect(result.sent).toBe(1);
      expect(mailer.sent[0]!.to).toBe('ada@example.test');
      expect(logs.join('\n')).not.toContain('bola');
    });

    it('stops for the day once 350 scheduled emails have gone out', async () => {
      const ada = addUser(store, 'Ada Obi');
      addSettings(store, ada.id);
      store.sends.insertMany(
        Array.from({ length: 350 }, (_, i) => ({ kind: 'morning' as const, userId: `u${i}`, forDate: '2026-12-17', key: '', at: THURSDAY('07:00') })),
      );
      expect((await run(THURSDAY('07:01'))).sent).toBe(0);
    });

    it('forgets sends after 35 days, but not a parent’s choice to stop', async () => {
      const old = at('2026-11-01T10:00:00Z');
      store.sends.insertMany([
        { kind: 'morning', userId: 'x', forDate: '2026-11-01', key: '', at: old },
        { kind: 'report-stopped', userId: 'y', forDate: '2026-11-01', key: 'k', at: old },
        { kind: 'evening', userId: 'z', forDate: '2026-12-16', key: '', at: at('2026-12-16T18:00:00Z') },
      ]);
      await run(THURSDAY('07:01'));
      expect(store.sends.rows.map((r) => r.userId)).toEqual(['y', 'z']);
    });
  });
});
