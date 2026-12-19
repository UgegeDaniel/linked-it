import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';
import { createDb } from '../index.js';
import { questions, subjects, topics } from '../schema.js';
import { adultSubjects } from './adult.js';

/** A stable id from the question text, so running the seed again updates rather than duplicates. */
function questionId(subjectId: string, prompt: string): string {
  const h = createHash('sha256').update(`${subjectId}\n${prompt}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const { db, close } = createDb(url);
  try {
    await db.transaction(async (tx) => {
      for (const [i, s] of adultSubjects.entries()) {
        await tx
          .insert(subjects)
          .values({ id: s.id, name: s.name, shortName: s.shortName, blurb: s.blurb, audience: 'adult', sortOrder: i })
          .onConflictDoUpdate({ target: subjects.id, set: { name: s.name, shortName: s.shortName, blurb: s.blurb, sortOrder: i } });
        for (const t of s.topics) {
          await tx
            .insert(topics)
            .values({ id: t.id, subjectId: s.id, name: t.name, notes: t.notes })
            .onConflictDoUpdate({ target: topics.id, set: { name: t.name, notes: t.notes } });
        }
        for (const q of s.questions) {
          const row = {
            subjectId: s.id,
            topicId: q.topic,
            prompt: q.prompt,
            options: q.options.map((text, k) => ({ key: 'ABCD'[k]!, text })),
            answerKey: q.answer,
            explanation: q.explanation,
          };
          // New questions start approved. Re-running keeps an admin's approve/reject decision.
          await tx
            .insert(questions)
            .values({ id: questionId(s.id, q.prompt), ...row, status: 'approved' })
            .onConflictDoUpdate({ target: questions.id, set: row });
        }
      }
    });
    const [count] = await db.execute<{ n: number }>(sql`select count(*)::int as n from questions where status = 'approved'`);
    console.log(`Seeded ${adultSubjects.length} subjects; ${count?.n ?? 0} approved questions in the bank.`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
