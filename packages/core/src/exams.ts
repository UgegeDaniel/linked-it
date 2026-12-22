// Student sign-up and profile: countries, their regions and classes, the exams each class sits, and the
// subjects each exam sets. Built from the exam bodies' and ministries' own pages (see the design,
// docs/superpowers/specs/2026-12-22-exam-catalogue-design.md). Names, classes and subjects only: no exam content.

export const STUDENT_QUESTIONS_PER_DAY = 60;
export const MAX_STUDENT_SUBJECTS = 9;
export const MAX_STUDENT_EXAMS = 5;

export interface ExamSubject {
  id: string;
  name: string;
  shortName: string;
}

const subject = (name: string, shortName = name): ExamSubject => ({ id: slug(name), name, shortName });

function slug(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-');
}

/** The app's subjects: every question in the bank belongs to one, and every exam's subjects are drawn from them. */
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
  subject('Statistics'),
  subject('Commerce'),
  subject('Financial Accounting', 'Accounting'),
  subject('Christian Religious Studies', 'CRS'),
  subject('Islamic Religious Studies', 'IRS'),
  subject('Religious Studies', 'RS'),
  subject('General Science', 'Science'),
  subject('National Values Education', 'National Values'),
  subject('Business Studies', 'Business'),
  subject('Social Studies'),
  subject('German'),
];

export interface ClassLevel {
  id: string;
  label: string;
}

export interface Country {
  name: string;
  /** What a region is called there; absent where the country has no regions. */
  regionLabel?: 'Nation' | 'State' | 'Province or territory';
  regions?: string[];
}

export interface Exam {
  id: string;
  /** "WAEC (WASSCE)": the full name. */
  name: string;
  /** "WAEC": in lists and emails. */
  shortName: string;
  /** Who sets it, for grouping. */
  body: string;
  countries: string[];
  /** Where it applies within its one country; absent means everywhere in its countries. */
  regions?: string[];
  /** The classes that sit it, and the class before, for preparing early. */
  classes: string[];
  subjects: string[];
  required: string[];
  sittings: string;
  multipleChoice: 'most' | 'some' | 'none';
  /** Kept so existing students' choices still read; never offered. */
  retired?: true;
}

const UK_NATIONS = ['England', 'Wales', 'Northern Ireland', 'Scotland'];
const US_STATES = [
  'Alabama',
  'Alaska',
  'Arizona',
  'Arkansas',
  'California',
  'Colorado',
  'Connecticut',
  'Delaware',
  'District of Columbia',
  'Florida',
  'Georgia',
  'Hawaii',
  'Idaho',
  'Illinois',
  'Indiana',
  'Iowa',
  'Kansas',
  'Kentucky',
  'Louisiana',
  'Maine',
  'Maryland',
  'Massachusetts',
  'Michigan',
  'Minnesota',
  'Mississippi',
  'Missouri',
  'Montana',
  'Nebraska',
  'Nevada',
  'New Hampshire',
  'New Jersey',
  'New Mexico',
  'New York',
  'North Carolina',
  'North Dakota',
  'Ohio',
  'Oklahoma',
  'Oregon',
  'Pennsylvania',
  'Rhode Island',
  'South Carolina',
  'South Dakota',
  'Tennessee',
  'Texas',
  'Utah',
  'Vermont',
  'Virginia',
  'Washington',
  'West Virginia',
  'Wisconsin',
  'Wyoming',
];
const CANADA_REGIONS = [
  'Alberta',
  'British Columbia',
  'Manitoba',
  'New Brunswick',
  'Newfoundland and Labrador',
  'Northwest Territories',
  'Nova Scotia',
  'Nunavut',
  'Ontario',
  'Prince Edward Island',
  'Quebec',
  'Saskatchewan',
  'Yukon',
];

/** Each country, in sign-up order: West Africa first, as before, then the UK, US and Canada. */
export const COUNTRIES: Country[] = [
  { name: 'Nigeria' },
  { name: 'Ghana' },
  { name: 'Sierra Leone' },
  { name: 'The Gambia' },
  { name: 'Liberia' },
  { name: 'United Kingdom', regionLabel: 'Nation', regions: UK_NATIONS },
  { name: 'United States', regionLabel: 'State', regions: US_STATES },
  { name: 'Canada', regionLabel: 'Province or territory', regions: CANADA_REGIONS },
];

const level = (label: string): ClassLevel => ({ id: slug(label), label });
const LEFT_SCHOOL = level('Left school');
const range = (prefix: string, from: number, to: number, sep = ' ') => Array.from({ length: to - from + 1 }, (_, i) => level(`${prefix}${sep}${from + i}`));

/** The classes a student aged 13–20 can be in, ending with Left school. */
export function classesFor(country: string, region: string | null): ClassLevel[] {
  switch (country) {
    case 'Nigeria':
    case 'Sierra Leone':
      return [...range('JSS', 1, 3, ''), ...range('SS', 1, 3, ''), LEFT_SCHOOL];
    case 'Ghana':
      return [...range('JHS', 1, 3), ...range('SHS', 1, 3), LEFT_SCHOOL];
    case 'The Gambia':
    case 'Liberia':
      return [...range('Grade', 7, 12), LEFT_SCHOOL];
    case 'United Kingdom':
      if (region === 'Scotland') return [...range('S', 2, 6, ''), LEFT_SCHOOL];
      if (region === 'Northern Ireland') return [...range('Year', 9, 14), LEFT_SCHOOL];
      return [...range('Year', 8, 13), LEFT_SCHOOL];
    case 'Canada':
      if (region === 'Quebec')
        return [
          { id: 'secondary-2', label: 'Secondary II' },
          { id: 'secondary-3', label: 'Secondary III' },
          { id: 'secondary-4', label: 'Secondary IV' },
          { id: 'secondary-5', label: 'Secondary V' },
          { id: 'cegep', label: 'CEGEP' },
          LEFT_SCHOOL,
        ];
      return [...range('Grade', 8, 12), LEFT_SCHOOL];
    case 'United States':
      return [...range('Grade', 8, 12), LEFT_SCHOOL];
    default:
      return [];
  }
}

const S = (...names: string[]): string[] => names.map(slug);
const EN_MA = S('English Language', 'Mathematics');
const WEST_AFRICA = ['Nigeria', 'Ghana', 'Sierra Leone', 'The Gambia', 'Liberia'];
const SENIOR_WA = ['ss1', 'ss2', 'ss3', 'shs-1', 'shs-2', 'shs-3', 'grade-10', 'grade-11', 'grade-12'];
const WASSCE_SUBJECTS = S(
  'English Language',
  'Mathematics',
  'Further Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Agricultural Science',
  'Economics',
  'Government',
  'Geography',
  'Literature in English',
  'Civic Education',
  'Commerce',
  'Financial Accounting',
  'Christian Religious Studies',
  'Islamic Religious Studies',
  'History',
  'Computer Science',
  'French',
);
const JUNIOR_WA_SUBJECTS = S(
  'English Language',
  'Mathematics',
  'General Science',
  'National Values Education',
  'Social Studies',
  'Business Studies',
  'Civic Education',
  'Agricultural Science',
  'French',
  'Christian Religious Studies',
  'Islamic Religious Studies',
);
const GCSE_FULL = S(
  'English Language',
  'Mathematics',
  'English Literature',
  'Statistics',
  'Physics',
  'Chemistry',
  'Biology',
  'Geography',
  'History',
  'Religious Studies',
  'Computer Science',
  'Business Studies',
  'Economics',
  'Psychology',
  'French',
  'Spanish',
  'German',
);
const without = (list: string[], ...names: string[]) => list.filter((s) => !S(...names).includes(s));
const GCSE_WALES_NI = without(GCSE_FULL, 'Statistics', 'Economics', 'Psychology');
const A_LEVEL = S(
  'Mathematics',
  'Further Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Psychology',
  'Economics',
  'Business Studies',
  'English Literature',
  'English Language',
  'History',
  'Geography',
  'Religious Studies',
  'Computer Science',
  'French',
  'Spanish',
  'German',
);
const NATIONAL_5 = S(
  'English Language',
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'Geography',
  'History',
  'Religious Studies',
  'Business Studies',
  'French',
  'Spanish',
  'German',
);
const HIGHER = [...NATIONAL_5, ...S('Economics', 'Psychology')];
const IGCSE = S(
  'English Language',
  'Mathematics',
  'English Literature',
  'Further Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Geography',
  'History',
  'Computer Science',
  'Economics',
  'Business Studies',
  'French',
  'Spanish',
  'German',
  'Religious Studies',
);
const AP = S(
  'English Language',
  'English Literature',
  'Mathematics',
  'Statistics',
  'Computer Science',
  'Physics',
  'Chemistry',
  'Biology',
  'Economics',
  'Psychology',
  'Government',
  'History',
  'Geography',
  'French',
  'Spanish',
  'German',
);
const GCSE_EW = ['year-9', 'year-10', 'year-11', 'left-school'];
const GCSE_NI = ['year-10', 'year-11', 'year-12', 'left-school'];
const A_EW = ['year-11', 'year-12', 'year-13', 'left-school'];
const A_NI = ['year-12', 'year-13', 'year-14', 'left-school'];
const MAY_JUNE = 'May/June; November resits in English and Maths';

const gcse = (board: string, id: string, regions: string[], classes: string[], subjects: string[]): Exam => ({
  id: `gcse-${id}`,
  name: `${board} GCSE`,
  shortName: `${board} GCSE`,
  body: board,
  countries: ['United Kingdom'],
  regions,
  classes,
  subjects,
  required: EN_MA,
  sittings: MAY_JUNE,
  multipleChoice: 'some',
});
const aLevel = (board: string, id: string, regions: string[], classes: string[]): Exam => ({
  id: `alevel-${id}`,
  name: `${board} A Level`,
  shortName: `${board} A Level`,
  body: board,
  countries: ['United Kingdom'],
  regions,
  classes,
  subjects: A_LEVEL,
  required: [],
  sittings: 'May/June',
  multipleChoice: 'some',
});
const canada = (
  id: string,
  name: string,
  shortName: string,
  body: string,
  regions: string[],
  classes: string[],
  subjects: string[],
  required: string[],
  sittings: string,
): Exam => ({
  id,
  name,
  shortName,
  body,
  countries: ['Canada'],
  regions,
  classes,
  subjects,
  required,
  sittings,
  multipleChoice: 'some',
});

/** Every exam, active and retired, in the order sign-up and the tutor's list show them. */
export const EXAMS_LIST: Exam[] = [
  // West Africa
  {
    id: 'waec',
    name: 'WAEC (WASSCE)',
    shortName: 'WAEC',
    body: 'WAEC',
    countries: WEST_AFRICA,
    classes: SENIOR_WA,
    subjects: WASSCE_SUBJECTS,
    required: EN_MA,
    sittings: 'May/June',
    multipleChoice: 'most',
  },
  {
    id: 'waec-private',
    name: 'WAEC (WASSCE for private candidates)',
    shortName: 'WAEC private',
    body: 'WAEC',
    countries: WEST_AFRICA,
    classes: ['ss3', 'shs-3', 'grade-12', 'left-school'],
    subjects: WASSCE_SUBJECTS,
    required: EN_MA,
    sittings: 'January/February and a second series later in the year',
    multipleChoice: 'most',
  },
  {
    id: 'neco',
    name: 'NECO (SSCE Internal)',
    shortName: 'NECO',
    body: 'NECO',
    countries: ['Nigeria'],
    classes: ['ss1', 'ss2', 'ss3'],
    subjects: WASSCE_SUBJECTS,
    required: EN_MA,
    sittings: 'June/July',
    multipleChoice: 'most',
  },
  {
    id: 'neco-external',
    name: 'NECO (SSCE External)',
    shortName: 'NECO External',
    body: 'NECO',
    countries: ['Nigeria'],
    classes: ['ss3', 'left-school'],
    subjects: WASSCE_SUBJECTS,
    required: EN_MA,
    sittings: 'November/December',
    multipleChoice: 'most',
  },
  {
    id: 'jamb',
    name: 'JAMB (UTME)',
    shortName: 'JAMB',
    body: 'JAMB',
    countries: ['Nigeria'],
    classes: ['ss2', 'ss3', 'left-school'],
    subjects: S(
      'English Language',
      'Mathematics',
      'Physics',
      'Chemistry',
      'Biology',
      'Agricultural Science',
      'Economics',
      'Commerce',
      'Financial Accounting',
      'Government',
      'Geography',
      'History',
      'Literature in English',
      'Christian Religious Studies',
      'Islamic Religious Studies',
      'Computer Science',
      'French',
    ),
    required: S('English Language'),
    sittings: 'March–May',
    multipleChoice: 'most',
  },
  {
    id: 'nabteb',
    name: 'NABTEB (NBC/NTC)',
    shortName: 'NABTEB',
    body: 'NABTEB',
    countries: ['Nigeria'],
    classes: ['ss1', 'ss2', 'ss3', 'left-school'],
    subjects: S(
      'English Language',
      'Mathematics',
      'Physics',
      'Chemistry',
      'Biology',
      'Economics',
      'Literature in English',
      'Computer Science',
      'Civic Education',
      'Agricultural Science',
      'Geography',
      'Christian Religious Studies',
      'Islamic Religious Studies',
      'Government',
      'Further Mathematics',
      'Commerce',
    ),
    required: EN_MA,
    sittings: 'May/June and November/December',
    multipleChoice: 'most',
  },
  {
    id: 'bece',
    name: 'BECE',
    shortName: 'BECE',
    body: 'BECE',
    countries: ['Nigeria', 'Ghana', 'Sierra Leone'],
    classes: ['jss2', 'jss3', 'jhs-2', 'jhs-3'],
    subjects: JUNIOR_WA_SUBJECTS,
    required: EN_MA,
    sittings: 'Once a year',
    multipleChoice: 'most',
  },
  {
    id: 'gabece',
    name: 'GABECE',
    shortName: 'GABECE',
    body: 'WAEC',
    countries: ['The Gambia'],
    classes: ['grade-8', 'grade-9'],
    subjects: JUNIOR_WA_SUBJECTS,
    required: EN_MA,
    sittings: 'Once a year',
    multipleChoice: 'most',
  },
  // United Kingdom
  gcse('AQA', 'aqa', ['England', 'Wales'], GCSE_EW, GCSE_FULL),
  gcse('Pearson Edexcel', 'edexcel', ['England', 'Wales'], GCSE_EW, without(GCSE_FULL, 'Economics')),
  gcse('OCR', 'ocr', ['England', 'Wales'], GCSE_EW, without(GCSE_FULL, 'Statistics')),
  gcse('Eduqas', 'eduqas', ['England'], GCSE_EW, without(GCSE_FULL, 'Statistics', 'Psychology', 'Economics')),
  gcse('WJEC', 'wjec', ['Wales'], GCSE_EW, GCSE_WALES_NI),
  gcse('CCEA', 'ccea', ['Northern Ireland'], GCSE_NI, GCSE_WALES_NI),
  aLevel('AQA', 'aqa', ['England', 'Wales'], A_EW),
  aLevel('Pearson Edexcel', 'edexcel', ['England', 'Wales'], A_EW),
  aLevel('OCR', 'ocr', ['England', 'Wales'], A_EW),
  aLevel('Eduqas', 'eduqas', ['England'], A_EW),
  aLevel('WJEC', 'wjec', ['Wales'], A_EW),
  aLevel('CCEA', 'ccea', ['Northern Ireland'], A_NI),
  {
    id: 'national-5',
    name: 'National 5',
    shortName: 'National 5',
    body: 'Qualifications Scotland',
    countries: ['United Kingdom'],
    regions: ['Scotland'],
    classes: ['s3', 's4', 'left-school'],
    subjects: NATIONAL_5,
    required: EN_MA,
    sittings: 'April–June',
    multipleChoice: 'some',
  },
  {
    id: 'higher',
    name: 'Higher',
    shortName: 'Higher',
    body: 'Qualifications Scotland',
    countries: ['United Kingdom'],
    regions: ['Scotland'],
    classes: ['s4', 's5', 'left-school'],
    subjects: HIGHER,
    required: [],
    sittings: 'April–June',
    multipleChoice: 'some',
  },
  {
    id: 'advanced-higher',
    name: 'Advanced Higher',
    shortName: 'Advanced Higher',
    body: 'Qualifications Scotland',
    countries: ['United Kingdom'],
    regions: ['Scotland'],
    classes: ['s5', 's6'],
    subjects: HIGHER,
    required: [],
    sittings: 'April–June',
    multipleChoice: 'some',
  },
  {
    id: 'igcse-cambridge',
    name: 'Cambridge IGCSE',
    shortName: 'Cambridge IGCSE',
    body: 'Cambridge International',
    countries: ['United Kingdom'],
    regions: UK_NATIONS,
    classes: ['year-9', 'year-10', 'year-11', 'year-12', 's3', 's4'],
    subjects: IGCSE,
    required: [],
    sittings: 'February/March, May/June and October/November',
    multipleChoice: 'some',
  },
  {
    id: 'igcse-edexcel',
    name: 'Pearson Edexcel International GCSE',
    shortName: 'Edexcel International GCSE',
    body: 'Pearson Edexcel',
    countries: ['United Kingdom'],
    regions: UK_NATIONS,
    classes: ['year-9', 'year-10', 'year-11', 'year-12', 's3', 's4'],
    subjects: IGCSE,
    required: [],
    sittings: 'January and May/June',
    multipleChoice: 'some',
  },
  // United States (SAT and AP in Canada too)
  {
    id: 'psat-8-9',
    name: 'PSAT 8/9',
    shortName: 'PSAT 8/9',
    body: 'College Board',
    countries: ['United States'],
    classes: ['grade-8', 'grade-9'],
    subjects: EN_MA,
    required: EN_MA,
    sittings: 'October and March–April',
    multipleChoice: 'most',
  },
  {
    id: 'psat-10',
    name: 'PSAT 10',
    shortName: 'PSAT 10',
    body: 'College Board',
    countries: ['United States'],
    classes: ['grade-10'],
    subjects: EN_MA,
    required: EN_MA,
    sittings: 'March–April',
    multipleChoice: 'most',
  },
  {
    id: 'psat-nmsqt',
    name: 'PSAT/NMSQT',
    shortName: 'PSAT/NMSQT',
    body: 'College Board',
    countries: ['United States'],
    classes: ['grade-10', 'grade-11'],
    subjects: EN_MA,
    required: EN_MA,
    sittings: 'October',
    multipleChoice: 'most',
  },
  {
    id: 'sat',
    name: 'SAT',
    shortName: 'SAT',
    body: 'College Board',
    countries: ['United States', 'Canada'],
    classes: ['grade-10', 'grade-11', 'grade-12', 'left-school'],
    subjects: EN_MA,
    required: EN_MA,
    sittings: 'August–June, about seven dates a year',
    multipleChoice: 'most',
  },
  {
    id: 'act',
    name: 'ACT',
    shortName: 'ACT',
    body: 'ACT',
    countries: ['United States'],
    classes: ['grade-10', 'grade-11', 'grade-12', 'left-school'],
    subjects: S('English Language', 'Mathematics', 'Physics', 'Chemistry', 'Biology'),
    required: EN_MA,
    sittings: 'September–July, about seven dates a year',
    multipleChoice: 'most',
  },
  {
    id: 'ap',
    name: 'AP (Advanced Placement)',
    shortName: 'AP',
    body: 'College Board',
    countries: ['United States', 'Canada'],
    classes: ['grade-9', 'grade-10', 'grade-11', 'grade-12'],
    subjects: AP,
    required: [],
    sittings: 'May',
    multipleChoice: 'most',
  },
  {
    id: 'clep',
    name: 'CLEP',
    shortName: 'CLEP',
    body: 'College Board',
    countries: ['United States'],
    classes: ['grade-11', 'grade-12', 'left-school'],
    subjects: S(
      'Mathematics',
      'English Language',
      'English Literature',
      'Biology',
      'Chemistry',
      'History',
      'Government',
      'Psychology',
      'Economics',
      'French',
      'Spanish',
      'German',
    ),
    required: [],
    sittings: 'All year',
    multipleChoice: 'most',
  },
  {
    id: 'regents',
    name: 'New York Regents Exams',
    shortName: 'Regents',
    body: 'New York State Education Department',
    countries: ['United States'],
    regions: ['New York'],
    classes: ['grade-8', 'grade-9', 'grade-10', 'grade-11', 'grade-12'],
    subjects: S('English Language', 'Mathematics', 'Biology', 'Chemistry', 'Physics', 'General Science', 'History', 'Geography', 'French', 'Spanish', 'German'),
    required: EN_MA,
    sittings: 'January, June and August',
    multipleChoice: 'some',
  },
  // Canada
  canada(
    'alberta-diploma',
    'Alberta Diploma Exams',
    'Alberta Diploma',
    'Alberta Education',
    ['Alberta', 'Northwest Territories', 'Nunavut'],
    ['grade-11', 'grade-12'],
    S('English Language', 'Mathematics', 'French', 'Biology', 'Chemistry', 'Physics', 'General Science', 'Social Studies'),
    [],
    'November, January, April, June and August',
  ),
  canada(
    'alberta-pat-9',
    'Alberta Grade 9 Provincial Achievement Tests',
    'Alberta Grade 9 PATs',
    'Alberta Education',
    ['Alberta', 'Nunavut'],
    ['grade-8', 'grade-9'],
    S('English Language', 'Mathematics', 'French', 'General Science', 'Social Studies'),
    EN_MA,
    'January and June',
  ),
  canada(
    'bc-graduation',
    'BC Graduation Assessments',
    'BC Graduation Assessments',
    'BC Ministry of Education',
    ['British Columbia', 'Yukon', 'Northwest Territories'],
    ['grade-10', 'grade-11', 'grade-12'],
    EN_MA,
    EN_MA,
    'November, January, April and June',
  ),
  canada(
    'ontario-osslt',
    'Ontario Secondary School Literacy Test',
    'OSSLT',
    'EQAO',
    ['Ontario'],
    ['grade-9', 'grade-10'],
    S('English Language'),
    S('English Language'),
    'November and March–April',
  ),
  canada(
    'ontario-math-9',
    'Ontario Grade 9 Assessment of Mathematics',
    'Ontario Grade 9 Maths',
    'EQAO',
    ['Ontario'],
    ['grade-8', 'grade-9'],
    S('Mathematics'),
    S('Mathematics'),
    'January–February and June',
  ),
  canada(
    'quebec-ministerial',
    'Quebec ministerial exams',
    'Quebec ministerial exams',
    'Quebec Ministry of Education',
    ['Quebec'],
    ['secondary-3', 'secondary-4', 'secondary-5'],
    S('Mathematics', 'General Science', 'History', 'French', 'English Language'),
    [],
    'January, June and August',
  ),
  canada(
    'manitoba-grade-12',
    'Manitoba Grade 12 Provincial Tests',
    'Manitoba Grade 12 tests',
    'Manitoba Education',
    ['Manitoba'],
    ['grade-11', 'grade-12'],
    EN_MA,
    [],
    'January and May–June',
  ),
  canada(
    'nova-scotia-grade-10',
    'Nova Scotia Grade 10 Examinations',
    'Nova Scotia Grade 10 exams',
    'Nova Scotia Education',
    ['Nova Scotia'],
    ['grade-9', 'grade-10'],
    EN_MA,
    EN_MA,
    'June',
  ),
  canada(
    'new-brunswick',
    'New Brunswick Provincial Assessments',
    'New Brunswick assessments',
    'New Brunswick Education',
    ['New Brunswick'],
    ['grade-8', 'grade-9', 'grade-10'],
    S('English Language', 'Mathematics', 'General Science'),
    [],
    'January–February',
  ),
  canada(
    'pei-math-9',
    'PEI Grade 9 Mathematics Assessment',
    'PEI Grade 9 Maths',
    'PEI Education',
    ['Prince Edward Island'],
    ['grade-8', 'grade-9'],
    S('Mathematics'),
    S('Mathematics'),
    'June',
  ),
  // Retired: earlier students chose these before exams went by board or province.
  {
    id: 'gcse',
    name: 'GCSE',
    shortName: 'GCSE',
    body: 'GCSE',
    countries: ['United Kingdom'],
    classes: [],
    subjects: GCSE_FULL,
    required: EN_MA,
    sittings: '',
    multipleChoice: 'some',
    retired: true,
  },
  {
    id: 'alevel',
    name: 'A Level',
    shortName: 'A Level',
    body: 'A Level',
    countries: ['United Kingdom'],
    classes: [],
    subjects: A_LEVEL,
    required: [],
    sittings: '',
    multipleChoice: 'some',
    retired: true,
  },
  {
    id: 'provincial',
    name: 'Provincial exams',
    shortName: 'Provincial exams',
    body: 'Provincial exams',
    countries: ['Canada'],
    classes: [],
    subjects: AP,
    required: [],
    sittings: '',
    multipleChoice: 'some',
    retired: true,
  },
];

const BY_ID = new Map(EXAMS_LIST.map((e) => [e.id, e]));

/** Every exam's id, retired included: what a stored choice may hold. */
export const EXAM_IDS: string[] = EXAMS_LIST.map((e) => e.id);

/** The active exams in each country, for the tutor's choices. */
export const ACTIVE_EXAMS_BY_COUNTRY: { country: string; exams: { id: string; shortName: string; body: string }[] }[] = COUNTRIES.map((c) => ({
  country: c.name,
  exams: EXAMS_LIST.filter((e) => !e.retired && e.countries.includes(c.name)).map((e) => ({ id: e.id, shortName: e.shortName, body: e.body })),
}));

export function examName(id: string): string {
  return BY_ID.get(id)?.name ?? id;
}

/** "WAEC", "AQA GCSE": the name lists and emails use. */
export function examShortName(id: string): string {
  return BY_ID.get(id)?.shortName ?? id;
}

export function examSubject(id: string): ExamSubject | undefined {
  return EXAM_SUBJECTS.find((s) => s.id === id);
}

/** The active exams a student in this country, region and class can sit or prepare for, in catalogue order. */
export function examsFor(country: string, region: string | null, classId: string): Exam[] {
  const own = examsOfClass(country, region, classId);
  if (own.length > 0) return own;
  // A class that sits nothing yet (England Year 8, JSS1) prepares for the exams of the next class up that sits some,
  // or, for the last class (Quebec's CEGEP), the class below.
  const classes = classesFor(country, region).map((c) => c.id);
  const at = classes.indexOf(classId);
  if (at === -1) return [];
  for (const id of [...classes.slice(at + 1), ...classes.slice(0, at).reverse()]) {
    const exams = examsOfClass(country, region, id);
    if (exams.length > 0) return exams;
  }
  return [];
}

function examsOfClass(country: string, region: string | null, classId: string): Exam[] {
  return EXAMS_LIST.filter(
    (e) => !e.retired && e.countries.includes(country) && (!e.regions || (region !== null && e.regions.includes(region))) && e.classes.includes(classId),
  );
}

/** The subjects the chosen exams set, in the app's subject order. */
export function subjectsFor(examIds: string[]): ExamSubject[] {
  const set = new Set(examIds.flatMap((id) => BY_ID.get(id)?.subjects ?? []));
  return EXAM_SUBJECTS.filter((s) => set.has(s.id));
}

/** The subjects the chosen exams make compulsory. */
export function requiredSubjects(examIds: string[]): string[] {
  const set = new Set(examIds.flatMap((id) => BY_ID.get(id)?.required ?? []));
  return EXAM_SUBJECTS.filter((s) => set.has(s.id)).map((s) => s.id);
}

/** Required subjects the student doesn't take. */
export function missingRequired(examIds: string[], subjectIds: string[]): string[] {
  return requiredSubjects(examIds).filter((s) => !subjectIds.includes(s));
}

/** Of the chosen exams, those that make subjects compulsory: for "… are required for WAEC and SAT". */
export function examsRequiring(examIds: string[]): string[] {
  return examIds.filter((e) => (BY_ID.get(e)?.required.length ?? 0) > 0);
}

/** "5 subjects: 12 questions each", or "7 subjects: 4 with 9 questions, 3 with 8". */
export function describeSplit(subjectCount: number, total = STUDENT_QUESTIONS_PER_DAY): string {
  const n = Math.max(1, subjectCount);
  const each = Math.floor(total / n);
  const extra = total - each * n;
  const label = `${n} subject${n === 1 ? '' : 's'}`;
  return extra ? `${label}: ${extra} with ${each + 1} questions, ${n - extra} with ${each}` : `${label}: ${each} questions each`;
}

export interface Profile {
  country: string;
  region: string | null;
  classId: string;
  examIds: string[];
}

export type ProfileError =
  'unknown_country' | 'region_needed' | 'unknown_region' | 'unknown_class' | 'no_exams' | 'too_many_exams' | 'unknown_exam' | 'retired_exam';

/** Checks a country, region, class and exams go together; returns what is wrong, or null. Subjects aren't checked. */
export function checkProfile(p: Profile): ProfileError | null {
  const country = COUNTRIES.find((c) => c.name === p.country);
  if (!country) return 'unknown_country';
  if (country.regions) {
    if (p.region === null) return 'region_needed';
    if (!country.regions.includes(p.region)) return 'unknown_region';
  } else if (p.region !== null) return 'unknown_region';
  if (!classesFor(p.country, p.region).some((c) => c.id === p.classId)) return 'unknown_class';
  if (p.examIds.length === 0) return 'no_exams';
  if (p.examIds.length > MAX_STUDENT_EXAMS) return 'too_many_exams';
  const offered = examsFor(p.country, p.region, p.classId).map((e) => e.id);
  for (const id of p.examIds) {
    if (BY_ID.get(id)?.retired) return 'retired_exam';
    if (!offered.includes(id)) return 'unknown_exam';
  }
  return null;
}

export type StudentChoiceError = ProfileError | 'no_subjects' | 'unknown_subject' | 'too_many_subjects' | 'missing_required';

/** Checks a sign-up: the profile, then subjects (which the chosen exams must set); returns what is wrong, or null. */
export function checkStudentChoice(p: Profile & { subjectIds: string[] }): StudentChoiceError | null {
  const problem = checkProfile(p);
  if (problem) return problem;
  if (p.subjectIds.length === 0) return 'no_subjects';
  const offered = subjectsFor(p.examIds).map((s) => s.id);
  if (p.subjectIds.some((s) => !offered.includes(s))) return 'unknown_subject';
  if (new Set(p.subjectIds).size > MAX_STUDENT_SUBJECTS) return 'too_many_subjects';
  if (missingRequired(p.examIds, p.subjectIds).length) return 'missing_required';
  return null;
}

/** What an existing student must still add: their region, their class, or an exact exam in place of a retired one. */
export function needsProfileUpdate(s: {
  country: string;
  region: string | null;
  classId: string | null;
  examIds: string[];
}): 'region' | 'class' | 'exam' | null {
  const country = COUNTRIES.find((c) => c.name === s.country);
  if (country?.regions && (s.region === null || !country.regions.includes(s.region))) return 'region';
  if (s.classId === null || !classesFor(s.country, s.region).some((c) => c.id === s.classId)) return 'class';
  if (s.examIds.some((id) => BY_ID.get(id)?.retired || !BY_ID.has(id))) return 'exam';
  return null;
}
