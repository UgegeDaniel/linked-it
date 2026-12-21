// Student sign-up (S2, S3): countries, their exam boards, and the exam subjects, from the design.

export const STUDENT_QUESTIONS_PER_DAY = 60;
export const MAX_STUDENT_SUBJECTS = 9;

export interface Exam {
  id: string;
  name: string;
  desc: string;
}

const SENIOR = 'Senior school certificate';
const JUNIOR = 'Junior school certificate';

const EXAMS: Record<string, Exam> = {
  waec: { id: 'waec', name: 'WAEC (WASSCE)', desc: SENIOR },
  neco: { id: 'neco', name: 'NECO (SSCE)', desc: SENIOR },
  jamb: { id: 'jamb', name: 'JAMB (UTME)', desc: 'University entrance' },
  bece: { id: 'bece', name: 'BECE', desc: JUNIOR },
  gabece: { id: 'gabece', name: 'GABECE', desc: JUNIOR },
};

/** Each country's exams, in the design's order. */
export const COUNTRIES: { name: string; exams: Exam[] }[] = [
  {
    name: 'Nigeria',
    exams: [EXAMS.waec!, EXAMS.neco!, EXAMS.jamb!, EXAMS.bece!],
  },
  { name: 'Ghana', exams: [EXAMS.waec!, EXAMS.bece!] },
  { name: 'Sierra Leone', exams: [EXAMS.waec!, EXAMS.bece!] },
  { name: 'The Gambia', exams: [EXAMS.waec!, EXAMS.gabece!] },
  { name: 'Liberia', exams: [EXAMS.waec!] },
];

export interface ExamSubject {
  id: string;
  name: string;
  shortName: string;
}

const subject = (name: string, shortName = name): ExamSubject => ({
  id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
  name,
  shortName,
});

export const EXAM_SUBJECTS: ExamSubject[] = [
  subject('English Language', 'English'),
  subject('Mathematics', 'Maths'),
  subject('Physics'),
  subject('Chemistry'),
  subject('Biology'),
  subject('Economics'),
  subject('Government'),
  subject('Literature in English', 'Literature'),
  subject('Further Mathematics', 'Further Maths'),
  subject('Geography'),
  subject('Civic Education', 'Civic Ed'),
  subject('Agricultural Science', 'Agric Science'),
];

/** Subjects an exam needs: "English Language and Mathematics are required for WAEC". */
const REQUIRED: Record<string, string[]> = {
  waec: ['english-language', 'mathematics'],
};

export function examName(id: string): string {
  return EXAMS[id]?.name ?? id;
}

export function examSubject(id: string): ExamSubject | undefined {
  return EXAM_SUBJECTS.find((s) => s.id === id);
}

/** The subjects the chosen exams make compulsory. */
export function requiredSubjects(examIds: string[]): string[] {
  return [...new Set(examIds.flatMap((e) => REQUIRED[e] ?? []))];
}

/** "5 subjects: 12 questions each", or "7 subjects: 4 with 9 questions, 3 with 8". */
export function describeSplit(subjectCount: number, total = STUDENT_QUESTIONS_PER_DAY): string {
  const n = Math.max(1, subjectCount);
  const each = Math.floor(total / n);
  const extra = total - each * n;
  const label = `${n} subject${n === 1 ? '' : 's'}`;
  return extra ? `${label}: ${extra} with ${each + 1} questions, ${n - extra} with ${each}` : `${label}: ${each} questions each`;
}

export type StudentChoiceError = 'unknown_country' | 'no_exams' | 'unknown_exam' | 'no_subjects' | 'unknown_subject' | 'too_many_subjects' | 'missing_required';

/** Checks a country, its exams and the subjects; returns what is wrong, or null. */
export function checkStudentChoice(country: string, examIds: string[], subjectIds: string[]): StudentChoiceError | null {
  const c = COUNTRIES.find((x) => x.name === country);
  if (!c) return 'unknown_country';
  if (examIds.length === 0) return 'no_exams';
  if (examIds.some((e) => !c.exams.some((x) => x.id === e))) return 'unknown_exam';
  if (subjectIds.length === 0) return 'no_subjects';
  if (subjectIds.some((s) => !examSubject(s))) return 'unknown_subject';
  if (new Set(subjectIds).size > MAX_STUDENT_SUBJECTS) return 'too_many_subjects';
  if (requiredSubjects(examIds).some((r) => !subjectIds.includes(r))) return 'missing_required';
  return null;
}
