import { GoogleSheetClient, slug } from '@linkedit/store';
import { loadExamBank, repoRow, SOURCE_FILE } from './exam-bank.js';

// Copies the starter exam questions into the Repo tab: `pnpm --filter @linkedit/api import:questions`.
// Questions already there (by QuestionID) are left alone, so it is safe to run again. The running
// server picks the new rows up on its next read of the Repo tab.

const sheetId = process.env.SHEET_ID;
const keyFile = process.env.GOOGLE_SERVICE_ACCOUNT_FILE;
const json = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
if (!sheetId || (!keyFile && !json)) {
  console.error('Set SHEET_ID and GOOGLE_SERVICE_ACCOUNT_FILE (or _JSON) in .env first.');
  process.exit(1);
}

const sheet = new GoogleSheetClient(sheetId, { keyFile, json });
const bank = loadExamBank();
const [header = [], ...rows] = await sheet.read('Repo');
const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase() === name);
// Without these the app would skip the rows, or file every question under the topic "General".
for (const needed of ['question', 'option a', 'option b', 'option c', 'option d', 'correct answer', 'subject', 'explanation', 'topic', 'questionid', 'status', 'source file']) {
  if (col(needed) === -1) throw new Error(`The Repo tab has no "${needed}" column`);
}
const existing = new Set(rows.map((r) => r[col('questionid')]));

// A subject is known by its name, so an adult subject already called, say, "Economics" would merge with
// the students' one: adults who chose it would get exam questions. Stop before adding anything.
const examIds = new Set(bank.map((s) => s.subjectId));
const clash = [...new Set(rows.filter((r) => r[col('source file')] !== SOURCE_FILE).map((r) => r[col('subject')] ?? ''))].filter((name) => examIds.has(slug(name)));
if (clash.length) throw new Error(`The Repo tab already has questions for ${clash.join(', ')}, which would mix with students' exam subjects. Rename them first.`);

const toAdd = bank.flatMap((s) => s.questions.filter((q) => !existing.has(q.id)).map((q) => repoRow(header, s.subjectName, q)));
for (const s of bank) {
  const added = s.questions.filter((q) => !existing.has(q.id)).length;
  console.log(`${s.subjectName}: ${s.questions.length} in the bank, ${added} to add`);
}
// A few hundred rows at a time keeps each request well inside the API's size limit.
for (let i = 0; i < toAdd.length; i += 200) await sheet.append('Repo', toAdd.slice(i, i + 200));
console.log(`Added ${toAdd.length} questions to the Repo tab.`);
