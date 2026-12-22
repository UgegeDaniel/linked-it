import { EXAM_SUBJECTS } from '@linkedit/core';
import { parseContent } from '@linkedit/store';
import { describe, expect, it } from 'vitest';
import { loadExamBank, repoRow } from './exam-bank.js';

// The starter exam questions in content/exam-questions, as the Repo tab will read them.

const HEADER = ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer', 'Question Type', 'Difficulty Level', 'Subject', 'Explanation', 'Source File', 'Topic', 'QuestionID', 'Status', 'Reset From'];

describe('exam question bank', () => {
  const bank = loadExamBank();

  // The starter bank covers the first 18 app subjects; subjects added with the exam catalogue start empty.
  const STARTER = EXAM_SUBJECTS.slice(0, 18).map((s) => s.id).sort();

  it('has at least 50 questions for each of the starter subjects', () => {
    expect(bank.map((s) => s.subjectId).sort()).toEqual(STARTER);
    for (const s of bank) expect(s.questions.length, s.subjectId).toBeGreaterThanOrEqual(50);
  });

  it('becomes Repo rows the app reads in full, under the right subjects', () => {
    const rows = bank.flatMap((s) => s.questions.map((q) => repoRow(HEADER, s.subjectName, q)));
    const content = parseContent([HEADER, ...rows], []);
    expect(content.skipped).toEqual([]);
    expect(content.questions).toHaveLength(rows.length);
    expect(content.subjects.map((s) => s.id).sort()).toEqual(STARTER);
    expect(content.subjects.find((s) => s.id === 'mathematics')?.shortName).toBe('Maths');
    for (const q of content.questions) expect(q.explanation, q.id).not.toBe('');
  });

  it('spreads the right answers across A to D', () => {
    const keys = bank.flatMap((s) => s.questions.map((q) => q.options.indexOf(q.answer)));
    for (const k of [0, 1, 2, 3]) expect(keys.filter((x) => x === k).length / keys.length).toBeGreaterThan(0.2);
  });
});
