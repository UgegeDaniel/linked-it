import { describe, expect, it } from 'vitest';
import { adultSubjects } from './adult.js';

describe('adult seed content', () => {
  for (const s of adultSubjects) {
    describe(s.name, () => {
      const topicIds = new Set(s.topics.map((t) => t.id));

      it('has notes for every topic', () => {
        for (const t of s.topics) expect(t.notes.length).toBeGreaterThan(20);
      });

      it('files every question under one of its topics', () => {
        for (const q of s.questions) expect(topicIds.has(q.topic), q.prompt).toBe(true);
      });

      it('has four different options and an explanation for every question', () => {
        for (const q of s.questions) {
          expect(new Set(q.options).size, q.prompt).toBe(4);
          expect(q.explanation.length, q.prompt).toBeGreaterThan(10);
        }
      });

      it('has no repeated questions', () => {
        expect(new Set(s.questions.map((q) => q.prompt)).size).toBe(s.questions.length);
      });

      it('has at least two questions per topic', () => {
        for (const t of s.topics) expect(s.questions.filter((q) => q.topic === t.id).length, t.name).toBeGreaterThanOrEqual(2);
      });
    });
  }

  it('uses ids unique across subjects', () => {
    const ids = adultSubjects.flatMap((s) => s.topics.map((t) => t.id));
    expect(new Set(ids).size).toBe(ids.length);
  });
});
