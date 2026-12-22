import { describe, expect, it } from 'vitest';
import { MemorySheetClient } from './sheet-client.js';
import { APP_TABS, parseContent, parseProjects, Store, type User } from './store.js';

// The Repo tab's real header, as in the "Daily Assessments" sheet.
const REPO_HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Question Type', 'Difficulty Level', 'Subject', 'Explanation', 'Source File', 'Topic', 'QuestionID', 'Status', 'Reset From'];

const repoRow = (over: Partial<Record<string, string>> = {}) => {
  const base: Record<string, string> = {
    Question: 'Which clause filters groups?',
    'Option A': 'WHERE',
    'Option B': 'LIMIT',
    'Option C': 'HAVING',
    'Option D': 'ORDER BY',
    'Correct Answer': 'HAVING',
    Subject: 'Data Analysis',
    Explanation: 'HAVING runs after GROUP BY.',
    Topic: 'SQL aggregates',
    QuestionID: 'q1',
    Status: 'Active',
    ...over,
  };
  return REPO_HEADER.map((h) => base[h] ?? '');
};

describe('parseContent', () => {
  it('reads active questions, finds the answer key from the answer text, and attaches study notes', () => {
    const c = parseContent([REPO_HEADER, repoRow()], [['Question', 'Study Note'], ['Which clause filters groups?', 'HAVING filters groups.']]);
    expect(c.subjects).toEqual([{ id: 'data-analysis', name: 'Data Analysis', shortName: 'Data', blurb: 'SQL aggregates', sortOrder: 0 }]);
    expect(c.questions[0]).toMatchObject({ id: 'q1', subjectId: 'data-analysis', topicName: 'SQL aggregates', answerKey: 'C', note: 'HAVING filters groups.' });
  });

  it('accepts a letter as the Correct Answer', () => {
    expect(parseContent([REPO_HEADER, repoRow({ 'Correct Answer': 'b' })], []).questions[0]!.answerKey).toBe('B');
  });

  it('leaves out inactive rows and reports rows it cannot use', () => {
    const c = parseContent(
      [
        REPO_HEADER,
        repoRow({ Status: 'Retired', QuestionID: 'old' }),
        repoRow({ 'Correct Answer': 'Nothing like this', QuestionID: 'bad' }),
        repoRow({ QuestionID: 'q1' }),
        repoRow({ QuestionID: 'q1', Question: 'Another' }),
      ],
      [],
    );
    expect(c.questions.map((q) => q.id)).toEqual(['q1']);
    expect(c.skipped).toEqual([
      { row: 3, reason: 'Correct Answer does not match any option' },
      { row: 5, reason: 'QuestionID q1 is used twice' },
    ]);
  });
});

const user = (id: string): User => ({
  id,
  googleId: `g-${id}`,
  email: `${id}@example.test`,
  name: 'Test',
  pictureUrl: null,
  role: 'learner',
  ageBand: null,
  onboardedAt: null,
  dateOfBirth: null,
  sessionEpoch: 0,
  lastSignInAt: null,
  lastSeenAt: null,
  createdAt: new Date('2026-12-19T09:00:00Z'),
});

async function openStore(initial: Record<string, string[][]> = {}) {
  const sheet = new MemorySheetClient({ Repo: [REPO_HEADER, repoRow()], ...initial });
  const store = new Store(sheet, { minWriteGapMs: 0 });
  await store.open();
  return { sheet, store };
}

describe('Store', () => {
  it('creates the app tabs with their headers and leaves other tabs alone', async () => {
    const { sheet } = await openStore({ Attempts: [['Timestamp'], ['12/9/2026']] });
    for (const t of Object.values(APP_TABS)) expect(sheet.data.get(t.name)![0]).toEqual(t.header);
    expect(sheet.data.get('Attempts')).toEqual([['Timestamp'], ['12/9/2026']]);
  });

  it('writes inserts, updates and removals to the right rows, in order', async () => {
    const { sheet, store } = await openStore();
    const a = user('a');
    const b = user('b');
    store.users.insert(a);
    store.users.insert(b);
    b.name = 'Changed';
    store.users.save(b);
    store.users.remove((u) => u.id === 'a');
    await store.flush();
    const rows = sheet.data.get('App Users')!;
    expect(rows).toHaveLength(2);
    expect(rows[1]![0]).toBe('b');
    expect(rows[1]![3]).toBe('Changed');
  });

  it('reads back what it wrote', async () => {
    const { sheet, store } = await openStore();
    store.users.insert({ ...user('a'), onboardedAt: new Date('2026-12-19T10:00:00Z'), ageBand: 'adult' });
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.users.rows[0]).toMatchObject({ id: 'a', ageBand: 'adult', onboardedAt: new Date('2026-12-19T10:00:00Z') });
  });

  it('keeps last sign-in and last seen times on users', async () => {
    const old = APP_TABS.users.header.slice(0, 11);
    const { sheet, store } = await openStore({ 'App Users': [old, ['b', 'g-b', 'b@example.test', 'B', '', 'learner', 'adult', '', '2026-12-19T09:00:00.000Z', '', '0']] });
    expect(store.users.rows[0]).toMatchObject({ id: 'b', lastSignInAt: null, lastSeenAt: null });
    store.users.insert({ ...user('a'), lastSignInAt: new Date('2026-12-20T08:00:00Z'), lastSeenAt: new Date('2026-12-21T09:30:00Z') });
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.users.rows.find((u) => u.id === 'a')).toMatchObject({ lastSignInAt: new Date('2026-12-20T08:00:00Z'), lastSeenAt: new Date('2026-12-21T09:30:00Z') });
  });

  it('keeps sign-ins and the admin log', async () => {
    const { sheet, store } = await openStore();
    const signIn = { id: 's1', userId: 'a', at: new Date('2026-12-21T09:00:00Z'), device: 'iPhone, Safari', place: 'Lagos, Nigeria' };
    const entry = { id: 'l1', at: new Date('2026-12-21T10:00:00Z'), adminId: 'x', userId: 'a', action: 'edit' as const, details: '{"name":["A","B"]}' };
    store.signIns.insert(signIn);
    store.adminLog.insert(entry);
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.signIns.rows).toEqual([signIn]);
    expect(again.adminLog.rows).toEqual([entry]);
  });

  it('keeps scheduled email sends and tutors\' test changes in their own tabs', async () => {
    const { sheet, store } = await openStore();
    expect(sheet.data.get('App Sends')![0]).toEqual(['Kind', 'UserID', 'ForDate', 'Key', 'At']);
    expect(sheet.data.get('App Test Changes')![0]).toEqual(['ID', 'StudentID', 'By', 'Summary', 'At']);
    const send = { kind: 'report-stopped' as const, userId: 'a', forDate: '2026-12-19', key: 'k1', at: new Date('2026-12-19T08:05:00Z') };
    const change = { id: 'c1', studentId: 'a', by: 't', summary: '40 questions on school days', at: new Date('2026-12-18T10:00:00Z') };
    store.sends.insert(send);
    store.testChanges.insert(change);
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.sends.rows).toEqual([send]);
    expect(again.testChanges.rows).toEqual([change]);
  });

  it('keeps email times and app settings in their own tabs', async () => {
    const { sheet, store } = await openStore();
    expect(sheet.data.get('App Email Times')![0]).toEqual(['UserID', 'MorningTime', 'MorningDays', 'EveningTime', 'EveningDays', 'ReportDay', 'ReportTime', 'SetBy', 'SetAt']);
    expect(sheet.data.get('App Config')![0]).toEqual(['Key', 'Value']);
    const times = { userId: 'a', morningHour: 6, morningDays: 'mon,tue', eveningHour: 20, eveningDays: 'every', reportDay: 'wed', reportHour: 10, setBy: 't', setAt: new Date('2026-12-21T10:00:00Z') };
    store.emailTimes.insert(times);
    store.config.insert({ key: 'MinTestDays', value: '5' });
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.emailTimes.rows).toEqual([times]);
    expect(again.config.rows).toEqual([{ key: 'MinTestDays', value: '5' }]);
  });

  it('keeps pass marks in their own tab, and forgets one that is removed', async () => {
    const { sheet, store } = await openStore();
    expect(sheet.data.get('App Pass Marks')![0]).toEqual(['StudentID', 'SubjectID', 'PassMark', 'SetBy', 'SetAt']);
    const all = { studentId: 'a', subjectId: '', passMark: 60, setBy: 't', setAt: new Date('2026-12-22T10:00:00Z') };
    const maths = { studentId: 'a', subjectId: 'mathematics', passMark: 70, setBy: 't', setAt: new Date('2026-12-22T10:00:00Z') };
    store.passMarks.insertMany([all, maths]);
    await store.flush();
    store.passMarks.remove((m) => m.subjectId === 'mathematics');
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.passMarks.rows).toEqual([all]);
  });

  it('reads chosen test days, and anything it does not understand as every day', async () => {
    const { sheet, store } = await openStore();
    store.settings.insertMany([
      { userId: 'a', questionsPerDay: 10, subjectIds: [], morningReminder: true, eveningNudge: true, timeZone: 'Africa/Lagos', theme: 'ember', mode: 'light', focusSubjectIds: [], testDays: 'mon,wed,fri,sat' },
      { userId: 'b', questionsPerDay: 10, subjectIds: [], morningReminder: true, eveningNudge: true, timeZone: 'Africa/Lagos', theme: 'ember', mode: 'light', focusSubjectIds: [], testDays: 'funday' },
    ]);
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.settings.rows.map((s) => s.testDays)).toEqual(['mon,wed,fri,sat', 'every']);
  });

  it('adds new columns to an older tab header, keeping its rows, so they read back after a restart', async () => {
    const old = ['UserID', 'QuestionsPerDay', 'SubjectIDs', 'MorningReminder', 'EveningNudge', 'TimeZone'];
    const { sheet, store } = await openStore({ 'App Settings': [old, ['a', '12', 'data-analysis', 'TRUE', 'FALSE', 'Africa/Lagos']] });
    expect(sheet.data.get('App Settings')![0]).toEqual(APP_TABS.settings.header);
    const s = store.settings.rows[0]!;
    expect(s).toMatchObject({ userId: 'a', questionsPerDay: 12, eveningNudge: false, theme: 'ember', mode: 'light' });
    s.theme = 'forest';
    s.mode = 'system';
    store.settings.save(s);
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.settings.rows[0]).toMatchObject({ userId: 'a', questionsPerDay: 12, theme: 'forest', mode: 'system' });
  });

  it('keeps a student’s region and class, and reads them as unset in older rows', async () => {
    const old = APP_TABS.students.header.slice(0, -2);
    expect(old.at(-1)).toBe('TutorID');
    const row = ['s1', 'Tobi', 'United Kingdom', 'gcse', '', '', '', 'FALSE', '', '', '0', '', '2026-12-01T00:00:00.000Z', ''];
    const { sheet, store } = await openStore({ 'App Students': [old, row] });
    expect(sheet.data.get('App Students')![0]!.slice(-2)).toEqual(['Region', 'Class']);
    const s = store.students.rows[0]!;
    expect([s.region, s.classId]).toEqual([null, null]);
    Object.assign(s, { region: 'England', classId: 'year-11' });
    store.students.save(s);
    await store.flush();
    const again = new Store(sheet, { minWriteGapMs: 0 });
    await again.open();
    expect(again.students.rows[0]).toMatchObject({ userId: 's1', examIds: ['gcse'], region: 'England', classId: 'year-11' });
  });

  it('refuses to start on a tab whose columns are in a different order', async () => {
    const sheet = new MemorySheetClient({ Repo: [REPO_HEADER, repoRow()], 'App Settings': [['QuestionsPerDay', 'UserID']] });
    await expect(new Store(sheet, { minWriteGapMs: 0 }).open()).rejects.toThrow(/App Settings/);
  });

  it('retries a failed write', async () => {
    const { sheet, store } = await openStore();
    sheet.failNext = 1;
    store.users.insert(user('a'));
    await store.flush();
    expect(sheet.data.get('App Users')).toHaveLength(2);
  });

  it('keeps memory and tries again later when a write keeps failing', async () => {
    const { sheet, store } = await openStore();
    sheet.failNext = 3;
    store.users.insert(user('a'));
    await store.flush();
    expect(store.users.rows).toHaveLength(1);
    expect(store.inSync).toBe(false);
    store.users.insert(user('b'));
    await store.flush();
    expect(store.inSync).toBe(true);
    expect(sheet.data.get('App Users')!.slice(1).map((r) => r[0])).toEqual(['a', 'b']);
  });

  it('never loses other rows when a removal fails to write', async () => {
    const { sheet, store } = await openStore();
    store.users.insert(user('a'));
    store.users.insert(user('b'));
    store.users.insert(user('c'));
    await store.flush();
    sheet.failNext = 3;
    store.users.remove((u) => u.id === 'a');
    await store.flush();
    expect(sheet.data.get('App Users')!.slice(1).map((r) => r[0])).toEqual(['a', 'b', 'c']); // untouched, not cleared
    await store.close();
    expect(sheet.data.get('App Users')!.slice(1).filter((r) => r.some((c) => c)).map((r) => r[0])).toEqual(['b', 'c']);
  });

  it('writes a change to the right row after an earlier write failed', async () => {
    const { sheet, store } = await openStore();
    sheet.failNext = 3;
    const a = user('a');
    const b = user('b');
    store.users.insert(a);
    await store.flush();
    store.users.insert(b);
    b.name = 'Started';
    store.users.save(b);
    await store.flush();
    const body = sheet.data.get('App Users')!.slice(1);
    expect(body.map((r) => [r[0], r[3]])).toEqual([['a', 'Test'], ['b', 'Started']]);
  });

  it('closes a gap left by a blank row so later updates hit the right record', async () => {
    const header = APP_TABS.users.header;
    const row = (id: string) => header.map((h) => (h === 'UserID' ? id : h === 'Name' ? 'Test' : h === 'CreatedAt' ? '2026-12-19T09:00:00.000Z' : ''));
    const { sheet, store } = await openStore({ 'App Users': [header, row('a'), [], row('b')] });
    await store.flush();
    const b = store.users.rows.find((u) => u.id === 'b')!;
    b.name = 'Changed';
    store.users.save(b);
    await store.flush();
    const body = sheet.data.get('App Users')!.slice(1).filter((r) => r.some((c) => c));
    expect(body.map((r) => [r[0], r[3]])).toEqual([['a', 'Test'], ['b', 'Changed']]);
  });

  it('rewrites the tab when a removal happens while a write is in flight', async () => {
    const { sheet, store } = await openStore();
    store.users.insert(user('a'));
    store.users.insert(user('b'));
    const pending = store.flush();
    store.users.remove((u) => u.id === 'a');
    await pending;
    await store.flush();
    const body = sheet.data.get('App Users')!.slice(1).filter((r) => r.some((c) => c));
    expect(body.map((r) => r[0])).toEqual(['b']);
  });

  it('sends a failed small change again without rewriting the tab', async () => {
    const { sheet, store } = await openStore();
    const a = user('a');
    store.users.insert(a);
    await store.flush();
    const before = sheet.writes;
    sheet.failNext = 1;
    a.name = 'Changed';
    store.users.save(a);
    await store.flush();
    expect(sheet.writes - before).toBe(2);
    expect(sheet.data.get('App Users')![1]![3]).toBe('Changed');
  });

  it('spaces writes out to stay inside the quota', async () => {
    const sheet = new MemorySheetClient({ Repo: [REPO_HEADER, repoRow()] });
    const store = new Store(sheet, { minWriteGapMs: 200 });
    await store.open();
    const started = Date.now();
    store.users.insert(user('a'));
    await store.flush();
    store.users.insert(user('b'));
    await store.flush();
    expect(Date.now() - started).toBeGreaterThanOrEqual(190);
  });
});

describe('parseProjects', () => {
  const header = ['ProjectID', 'Subject', 'Title', 'Brief', 'Milestones', 'Rubric', 'Source', 'Status'];
  const subjects = [
    { id: 'data-analysis', name: 'Data Analysis', shortName: 'Data', blurb: '', sortOrder: 0 },
    { id: 'web-development', name: 'Web Development', shortName: 'Web Dev', blurb: '', sortOrder: 1 },
  ];
  const row = (id: string, subject: string, status = 'Active') => [
    id,
    subject,
    `Lab ${id}`,
    'Goal: practise.',
    'Set up the repo | docs: add README | Pushed\nSpice: dark mode | feat: add dark mode | Both modes readable',
    '60 | Milestones done | From your ticks.\n10 | README | How to run it.\nnot a number | Broken | x',
    'Assessments',
    status,
  ];

  it('reads milestones and rubric lines and matches subjects by name or short name', () => {
    const skipped: { row: number; reason: string }[] = [];
    const out = parseProjects([header, row('D1', 'Data Analysis'), row('W1', 'Full Stack Web Development'), row('X', 'Data Analysis', 'Draft'), row('C1', 'Credit Risk')], subjects, skipped);
    expect(out.map((p) => [p.id, p.subjectId])).toEqual([
      ['D1', 'data-analysis'],
      ['W1', 'web-development'],
    ]);
    expect(out[0]!.milestones[1]).toEqual({ task: 'Spice: dark mode', commit: 'feat: add dark mode', doneWhen: 'Both modes readable' });
    expect(out[0]!.rubric).toEqual([
      { points: 60, name: 'Milestones done', description: 'From your ticks.' },
      { points: 10, name: 'README', description: 'How to run it.' },
    ]);
    expect(skipped).toEqual([{ row: 5, reason: 'Projects: C1 has no matching question subject' }]);
  });
});

describe('parseContent: past-paper source', () => {
  it('reads the optional Exam and Year columns, and leaves original questions without a source', () => {
    const header = ['Question', 'Option A', 'Option B', 'Correct Answer', 'Subject', 'QuestionID', 'Status', 'Exam', 'Year'];
    const { questions } = parseContent(
      [
        header,
        ['Q1', 'a', 'b', 'a', 'Mathematics', 'q1', 'Active', 'WAEC', '2019'],
        ['Q2', 'a', 'b', 'a', 'Mathematics', 'q2', 'Active', '', ''],
        ['Q3', 'a', 'b', 'a', 'Mathematics', 'q3', 'Active', 'WAEC', 'recent'],
        ['Q4', 'a', 'b', 'a', 'Mathematics', 'q4', 'Active', ' LinkedIt ', ' 2026 '],
      ],
      [],
    );
    // Shown on the question as written: "WAEC, 2019"; our own questions read "LinkedIt, 2026".
    expect(questions.map((q) => q.source)).toEqual(['WAEC, 2019', '', '', 'LinkedIt, 2026']);
  });
});
