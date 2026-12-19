import { describe, expect, it } from 'vitest';
import { MemorySheetClient } from './sheet-client.js';
import { APP_TABS, parseContent, Store, type User } from './store.js';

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
  createdAt: new Date('2026-12-19T09:00:00Z'),
});

async function openStore(initial: Record<string, string[][]> = {}) {
  const sheet = new MemorySheetClient({ Repo: [REPO_HEADER, repoRow()], ...initial });
  const store = new Store(sheet);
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
    const again = new Store(sheet);
    await again.open();
    expect(again.users.rows[0]).toMatchObject({ id: 'a', ageBand: 'adult', onboardedAt: new Date('2026-12-19T10:00:00Z') });
  });

  it('retries a failed write', async () => {
    const { sheet, store } = await openStore();
    sheet.failNext = 1;
    store.users.insert(user('a'));
    await store.flush();
    expect(sheet.data.get('App Users')).toHaveLength(2);
  });

  it('reloads from the sheet when a write keeps failing, so memory matches the sheet', async () => {
    const { sheet, store } = await openStore();
    sheet.failNext = 3;
    store.users.insert(user('a'));
    await store.flush();
    expect(store.users.rows).toHaveLength(0);
  });
});
