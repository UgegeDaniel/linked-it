import { emailPalette } from '@linkedit/core';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { button, page } from './consent.js';
import type { WeeklyReport } from './report-service.js';
import { eveningEmail, morningEmail, reportEmail } from './scheduled-emails.js';

const golden = JSON.parse(readFileSync(new URL('./__fixtures__/email-defaults.json', import.meta.url), 'utf8')) as Record<string, string>;
const links = { change: 'https://app.test/parent/CHANGE', full: 'https://app.test/report/FULL', stop: 'https://app.test/stop/STOP' };
const midnight = emailPalette('midnight');

const day = (date: string, letter: string, state: 'done' | 'missed' | 'rest' | 'before', score: number | null = null) => ({ date, letter, state, score });
const report: WeeklyReport = {
  firstName: 'Tobi',
  from: '2026-12-12',
  to: '2026-12-18',
  done: 4,
  of: 7,
  average: 64,
  lastWeekAverage: 60,
  firstScore: { day: 'Monday', score: 62 },
  lastScore: { day: 'Friday', score: 70 },
  days: [
    day('2026-12-12', 'S', 'missed'),
    day('2026-12-13', 'S', 'rest'),
    day('2026-12-14', 'M', 'done', 62),
    day('2026-12-15', 'T', 'done', 58),
    day('2026-12-16', 'W', 'missed'),
    day('2026-12-17', 'T', 'done', 66),
    day('2026-12-18', 'F', 'done', 70),
  ],
  overdue: ['Wednesday'],
  subjects: [
    { name: 'Maths', percent: 58, change: 4 },
    { name: 'Physics', percent: 67, change: 0 },
    { name: 'Chemistry', percent: 52, change: -3 },
    { name: 'Biology', percent: null, change: null },
  ],
  practise: { topic: 'Mole concept', subject: 'Chemistry' },
  tutorUpdates: ['Mr Emeka Bello changed Tobi’s test to 40 questions on school days'],
};

describe('existing emails', () => {
  it('look exactly as before when no theme is given', () => {
    expect(page('<p>x</p>')).toBe(golden.page);
    expect(button('https://a.test/x', 'Go', true)).toBe(golden.primary);
    expect(button(null, 'No', false)).toBe(golden.plain);
  });
});

describe('Saturday report email', () => {
  const email = reportEmail(report, 'ngozi@example.test', links, midnight);

  it('says how the week went in the subject and opening', () => {
    expect(email.to).toBe('ngozi@example.test');
    expect(email.subject).toBe('Tobi’s week: 4 tests, 64% average');
    expect(email.text).toContain('Tobi took 4 of 7 daily tests this week. Scores went up from 62% on Monday to 70% on Friday.');
    expect(email.text).toContain('1 test is overdue (Wednesday) and carries over to next week.');
  });

  it('shows each day, each subject, what to practise and tutor updates', () => {
    for (const bit of ['62', '58', '66', '70', 'Missed', 'Maths 58% (up 4)', 'Physics 67% (same)', 'Chemistry 52% (down 3)', 'Biology –']) {
      expect(email.text).toContain(bit);
    }
    expect(email.text).toContain('To practise next: Mole concept in Chemistry.');
    expect(email.text).toContain('Mr Emeka Bello changed Tobi’s test to 40 questions on school days');
    expect(email.html).toContain('Missed');
    expect(email.html).toContain('up 4');
  });

  it('links to a change, the full report and stopping, in the theme’s colours', () => {
    for (const href of Object.values(links)) {
      expect(email.html).toContain(href);
      expect(email.text).toContain(href);
    }
    expect(email.html).toContain(midnight.primary);
    expect(email.html).toContain(midnight.bg);
  });

  it('leaves the average out when no score can be shown yet', () => {
    expect(reportEmail({ ...report, done: 1, average: null }, 'p@example.test', links, midnight).subject).toBe('Tobi’s week: 1 test');
  });

  it('escapes names', () => {
    const html = reportEmail({ ...report, firstName: '<script>x</script>' }, 'p@example.test', links, midnight).html;
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
  });
});

describe('reminders', () => {
  const start = { start: 'https://app.test/today', stop: 'https://app.test/stop/STOP' };

  it('tells the learner what today’s test is in the morning', () => {
    const email = morningEmail('tobi@example.test', 'Tobi Okafor', 'test', '60 questions in 60 minutes: Maths, Physics and Chemistry', start, midnight);
    expect(email).toMatchObject({ to: 'tobi@example.test', subject: 'Today’s test is ready' });
    expect(email.text).toContain('60 questions in 60 minutes: Maths, Physics and Chemistry');
    expect(email.html).toContain(start.start);
    expect(email.html).toContain(start.stop);
  });

  it('nudges in the evening', () => {
    const email = eveningEmail('ada@example.test', 'Ada Obi', 'quiz', start, midnight);
    expect(email.subject).toBe('Today’s quiz is still waiting');
    expect(email.text).toContain(start.start);
    expect(email.text).toContain(start.stop);
  });
});
