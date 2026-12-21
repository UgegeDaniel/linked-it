// Student sign-up (S2, S3): countries, their exams, and the subjects offered there.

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
  gcse: { id: 'gcse', name: 'GCSE', desc: 'Secondary school qualification, at 16' },
  alevel: { id: 'alevel', name: 'A Level', desc: 'University entrance' },
  sat: { id: 'sat', name: 'SAT', desc: 'College admission test' },
  act: { id: 'act', name: 'ACT', desc: 'College admission test' },
  ap: { id: 'ap', name: 'AP', desc: 'Advanced Placement, college-level courses' },
  provincial: { id: 'provincial', name: 'Provincial exams', desc: 'Grade 12 diploma exams' },
};

export interface ExamSubject {
  id: string;
  name: string;
  shortName: string;
}

const subject = (name: string, shortName = name): ExamSubject => ({ id: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), name, shortName });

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
  subject('English Literature', 'Literature'),
  subject('History'),
  subject('Computer Science', 'Computing'),
  subject('Psychology'),
  subject('French'),
  subject('Spanish'),
];

export interface Country {
  name: string;
  exams: Exam[];
  /** The subjects offered there, as EXAM_SUBJECTS ids, in display order. */
  subjects: string[];
}

const WEST_AFRICA = [
  'english-language',
  'mathematics',
  'physics',
  'chemistry',
  'biology',
  'economics',
  'government',
  'literature-in-english',
  'further-mathematics',
  'geography',
  'civic-education',
  'agricultural-science',
];
const UK = [
  'english-language',
  'mathematics',
  'physics',
  'chemistry',
  'biology',
  'english-literature',
  'further-mathematics',
  'history',
  'geography',
  'economics',
  'computer-science',
  'french',
  'spanish',
];
const NORTH_AMERICA = [
  'english-language',
  'mathematics',
  'physics',
  'chemistry',
  'biology',
  'english-literature',
  'history',
  'economics',
  'computer-science',
  'psychology',
  'french',
  'spanish',
];

/** Each country's exams and subjects; West Africa in the design's order, then the UK, US and Canada. */
export const COUNTRIES: Country[] = [
  { name: 'Nigeria', exams: [EXAMS.waec!, EXAMS.neco!, EXAMS.jamb!, EXAMS.bece!], subjects: WEST_AFRICA },
  { name: 'Ghana', exams: [EXAMS.waec!, EXAMS.bece!], subjects: WEST_AFRICA },
  { name: 'Sierra Leone', exams: [EXAMS.waec!, EXAMS.bece!], subjects: WEST_AFRICA },
  { name: 'The Gambia', exams: [EXAMS.waec!, EXAMS.gabece!], subjects: WEST_AFRICA },
  { name: 'Liberia', exams: [EXAMS.waec!], subjects: WEST_AFRICA },
  { name: 'United Kingdom', exams: [EXAMS.gcse!, EXAMS.alevel!], subjects: UK },
  { name: 'United States', exams: [EXAMS.sat!, EXAMS.act!, EXAMS.ap!], subjects: NORTH_AMERICA },
  { name: 'Canada', exams: [EXAMS.provincial!, EXAMS.sat!, EXAMS.ap!], subjects: NORTH_AMERICA },
];

/**
 * Subjects an exam needs. "English Language and Mathematics are required for WAEC" (and NECO); English and Maths
 * GCSEs are compulsory in England; the SAT and ACT test English and Maths.
 */
const REQUIRED: Record<string, string[]> = {
  waec: ['english-language', 'mathematics'],
  neco: ['english-language', 'mathematics'],
  gcse: ['english-language', 'mathematics'],
  sat: ['english-language', 'mathematics'],
  act: ['english-language', 'mathematics'],
};

/** Every exam's id, for checking a tutor's choice. */
export const EXAM_IDS: string[] = Object.keys(EXAMS);

/** Every exam, once, in the order countries list them: the choices a tutor gets. */
export const ALL_EXAMS: { id: string; shortName: string }[] = [...new Map(COUNTRIES.flatMap((c) => c.exams).map((e) => [e.id, e])).values()].map((e) => ({
  id: e.id,
  shortName: e.name.replace(/\s*\(.*\)$/, ''),
}));

export function examName(id: string): string {
  return EXAMS[id]?.name ?? id;
}

/** "WAEC", "GCSE": the name without what's in brackets. */
export function examShortName(id: string): string {
  return examName(id).replace(/\s*\(.*\)$/, '');
}

export function examSubject(id: string): ExamSubject | undefined {
  return EXAM_SUBJECTS.find((s) => s.id === id);
}

/** A country's subjects, in display order. */
export function countrySubjects(country: string): ExamSubject[] {
  const c = COUNTRIES.find((x) => x.name === country);
  return (c?.subjects ?? []).flatMap((id) => examSubject(id) ?? []);
}

/** The subjects the chosen exams make compulsory. */
export function requiredSubjects(examIds: string[]): string[] {
  return [...new Set(examIds.flatMap((e) => REQUIRED[e] ?? []))];
}

/** Of the chosen exams, those that make subjects compulsory: for "… are required for WAEC and SAT". */
export function examsRequiring(examIds: string[]): string[] {
  return examIds.filter((e) => REQUIRED[e]);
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

/** Checks a country, its exams and the subjects (which must be offered there); returns what is wrong, or null. */
export function checkStudentChoice(country: string, examIds: string[], subjectIds: string[]): StudentChoiceError | null {
  const c = COUNTRIES.find((x) => x.name === country);
  if (!c) return 'unknown_country';
  if (examIds.length === 0) return 'no_exams';
  if (examIds.some((e) => !c.exams.some((x) => x.id === e))) return 'unknown_exam';
  if (subjectIds.length === 0) return 'no_subjects';
  if (subjectIds.some((s) => !c.subjects.includes(s))) return 'unknown_subject';
  if (new Set(subjectIds).size > MAX_STUDENT_SUBJECTS) return 'too_many_subjects';
  if (requiredSubjects(examIds).some((r) => !subjectIds.includes(r))) return 'missing_required';
  return null;
}
