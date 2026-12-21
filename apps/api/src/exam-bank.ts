import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXAM_SUBJECTS } from '@linkedit/core';

// The starter bank of students' exam questions, kept in content/exam-questions/<subject id>.json and
// copied into the Repo tab by import-questions.ts. Every question is original, in past-paper style.

export interface BankQuestion {
  id: string;
  question: string;
  options: string[];
  answer: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  type: string;
  topic: string;
  explanation: string;
}

export const BANK_DIR = new URL('../../../content/exam-questions/', import.meta.url);
export const SOURCE_FILE = 'linkedIt starter bank';

/** Reads every subject's file; throws on a question the Repo tab would skip or a subject that doesn't exist. */
export function loadExamBank(dir: URL = BANK_DIR) {
  const bank: { subjectId: string; subjectName: string; questions: BankQuestion[] }[] = [];
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    const subjectId = file.replace(/\.json$/, '');
    const subject = EXAM_SUBJECTS.find((s) => s.id === subjectId);
    if (!subject) throw new Error(`${file}: no exam subject with id ${subjectId}`);
    const questions = JSON.parse(readFileSync(join(fileURLToPath(dir), file), 'utf8')) as BankQuestion[];
    for (const q of questions) {
      const ok = /^[0-9a-f]{32}$/.test(q.id) && q.question && q.options.length === 4 && new Set(q.options).size === 4 && q.options.filter((o) => o === q.answer).length === 1;
      if (!ok) throw new Error(`${file}: question ${q.id || q.question.slice(0, 40)} is not valid`);
    }
    bank.push({ subjectId, subjectName: subject.name, questions });
  }
  return bank;
}

/** The question as a Repo row, in the order of the tab's header (columns it lacks are left out). */
export function repoRow(header: string[], subjectName: string, q: BankQuestion): string[] {
  const cells: Record<string, string> = {
    question: q.question,
    'option a': q.options[0]!,
    'option b': q.options[1]!,
    'option c': q.options[2]!,
    'option d': q.options[3]!,
    'correct answer': q.answer,
    'question type': q.type,
    'difficulty level': q.difficulty,
    subject: subjectName,
    explanation: q.explanation,
    'source file': SOURCE_FILE,
    topic: q.topic,
    questionid: q.id,
    status: 'Active',
  };
  return header.map((h) => cells[h.trim().toLowerCase()] ?? '');
}
