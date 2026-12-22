import { describe, expect, it } from 'vitest';
import {
  ACTIVE_EXAMS_BY_COUNTRY,
  checkProfile,
  checkStudentChoice,
  classesFor,
  COUNTRIES,
  describeSplit,
  EXAM_SUBJECTS,
  EXAMS_LIST,
  examName,
  examsFor,
  examShortName,
  examsRequiring,
  missingRequired,
  needsProfileUpdate,
  requiredSubjects,
  subjectsFor,
} from './exams.js';

const ids = (exams: { id: string }[]) => exams.map((e) => e.id);

describe('the exam catalogue', () => {
  it('offers Nigerian students the exams their class sits', () => {
    expect(ids(examsFor('Nigeria', null, 'ss2'))).toEqual(['waec', 'neco', 'jamb', 'nabteb']);
    const leavers = ids(examsFor('Nigeria', null, 'left-school'));
    expect(leavers).toEqual(expect.arrayContaining(['waec-private', 'neco-external', 'jamb', 'nabteb']));
    expect(leavers).not.toContain('waec');
    expect(ids(examsFor('Nigeria', null, 'jss3'))).toEqual(['bece']);
  });

  it('offers UK exams by nation and board, never the retired ones', () => {
    const england = ids(examsFor('United Kingdom', 'England', 'year-11'));
    expect(england).toEqual(expect.arrayContaining(['gcse-aqa', 'gcse-edexcel', 'gcse-ocr', 'gcse-eduqas', 'igcse-cambridge', 'igcse-edexcel']));
    for (const no of ['gcse-wjec', 'gcse', 'national-5', 'alevel']) expect(england).not.toContain(no);
    expect(ids(examsFor('United Kingdom', 'Scotland', 's5'))).toEqual(expect.arrayContaining(['higher', 'advanced-higher']));
    expect(ids(examsFor('United Kingdom', 'Wales', 'year-11'))).toContain('gcse-wjec');
    expect(ids(examsFor('United Kingdom', 'Northern Ireland', 'year-12'))).toContain('gcse-ccea');
  });

  it('offers the Regents only in New York, and SAT and AP where a province has no exams', () => {
    expect(ids(examsFor('United States', 'New York', 'grade-11'))).toContain('regents');
    expect(ids(examsFor('United States', 'Texas', 'grade-11'))).not.toContain('regents');
    expect(ids(examsFor('Canada', 'Saskatchewan', 'grade-12'))).toEqual(['sat', 'ap']);
    expect(ids(examsFor('Canada', 'Alberta', 'grade-12'))).toContain('alberta-diploma');
  });

  it('lists each country’s classes for ages 13 to 20, ending with Left school', () => {
    expect(classesFor('Canada', 'Quebec')[0]!.id).toBe('secondary-2');
    expect(classesFor('Canada', 'Ontario')[0]!.id).toBe('grade-8');
    expect(classesFor('Ghana', null)[0]!.id).toBe('jhs-1');
    expect(classesFor('United Kingdom', 'Scotland')[0]!.id).toBe('s2');
    for (const c of COUNTRIES) for (const region of c.regions ?? [null]) expect(classesFor(c.name, region).at(-1)!.id).toBe('left-school');
  });

  it('keeps the catalogue consistent', () => {
    const subjects = new Set(EXAM_SUBJECTS.map((s) => s.id));
    expect(new Set(EXAMS_LIST.map((e) => e.id)).size).toBe(EXAMS_LIST.length);
    for (const e of EXAMS_LIST) {
      for (const s of e.subjects) expect(subjects.has(s), `${e.id}: ${s}`).toBe(true);
      for (const r of e.required) expect(e.subjects, `${e.id} requires ${r}`).toContain(r);
      if (e.retired) continue;
      if (e.regions) {
        expect(e.countries, `${e.id} has regions in one country`).toHaveLength(1);
        const country = COUNTRIES.find((c) => c.name === e.countries[0])!;
        for (const r of e.regions) expect(country.regions, `${e.id}: ${r}`).toContain(r);
      }
      // A shared exam (WAEC across West Africa) lists each country's own class names.
      const classIds = new Set<string>();
      for (const name of e.countries) {
        const country = COUNTRIES.find((c) => c.name === name);
        expect(country, `${e.id}: ${name}`).toBeDefined();
        for (const r of country!.regions ?? [null]) for (const c of classesFor(name, r)) classIds.add(c.id);
      }
      for (const c of e.classes) expect(classIds.has(c), `${e.id}: ${c}`).toBe(true);
    }
  });

  it('keeps old exam IDs readable', () => {
    expect(examName('gcse')).toBe('GCSE');
    expect(examShortName('waec')).toBe('WAEC');
    expect(examName('provincial')).toBe('Provincial exams');
  });

  it('groups active exams by country for tutors', () => {
    const nigeria = ACTIVE_EXAMS_BY_COUNTRY.find((c) => c.country === 'Nigeria')!;
    expect(ids(nigeria.exams)).toEqual(['waec', 'waec-private', 'neco', 'neco-external', 'jamb', 'nabteb', 'bece']);
    expect(ACTIVE_EXAMS_BY_COUNTRY.flatMap((c) => ids(c.exams))).not.toContain('gcse');
  });
});

describe('classes with no exams of their own', () => {
  it('offers every class at least one exam, in every country and region', () => {
    const empty: string[] = [];
    for (const c of COUNTRIES)
      for (const region of c.regions ?? [null])
        for (const k of classesFor(c.name, region)) if (examsFor(c.name, region, k.id).length === 0) empty.push(`${c.name} ${region ?? ''} ${k.id}`);
    expect(empty).toEqual([]);
  });

  it('offers a younger class the exams of the next class up that has some', () => {
    expect(examsFor('United Kingdom', 'England', 'year-8').map((e) => e.id)).toEqual(examsFor('United Kingdom', 'England', 'year-9').map((e) => e.id));
    expect(examsFor('Liberia', null, 'grade-7').map((e) => e.id)).toContain('waec');
  });
});

describe('a student’s profile', () => {
  const ok = { country: 'Nigeria', region: null, classId: 'ss3', examIds: ['waec', 'jamb'] };

  it('accepts a country, class and exams that go together', () => {
    expect(checkProfile(ok)).toBeNull();
    expect(checkProfile({ country: 'United Kingdom', region: 'England', classId: 'year-11', examIds: ['gcse-aqa'] })).toBeNull();
  });

  it('names what is wrong', () => {
    expect(checkProfile({ ...ok, country: 'Narnia' })).toBe('unknown_country');
    expect(checkProfile({ ...ok, region: 'Alberta' })).toBe('unknown_region');
    expect(checkProfile({ country: 'United Kingdom', region: null, classId: 'year-11', examIds: ['gcse-aqa'] })).toBe('region_needed');
    expect(checkProfile({ country: 'United Kingdom', region: 'Atlantis', classId: 'year-11', examIds: ['gcse-aqa'] })).toBe('unknown_region');
    expect(checkProfile({ ...ok, classId: 'year-11' })).toBe('unknown_class');
    expect(checkProfile({ ...ok, examIds: [] })).toBe('no_exams');
    expect(checkProfile({ ...ok, examIds: ['waec', 'neco', 'jamb', 'nabteb', 'waec-private', 'neco-external'] })).toBe('too_many_exams');
    expect(checkProfile({ ...ok, examIds: ['gcse-aqa'] })).toBe('unknown_exam');
    expect(checkProfile({ ...ok, examIds: ['bece'] })).toBe('unknown_exam');
    expect(checkProfile({ country: 'United Kingdom', region: 'England', classId: 'year-11', examIds: ['gcse'] })).toBe('retired_exam');
  });

  it('checks subjects at sign-up against the chosen exams', () => {
    const core = ['english-language', 'mathematics', 'physics'];
    expect(checkStudentChoice({ ...ok, subjectIds: core })).toBeNull();
    expect(checkStudentChoice({ ...ok, examIds: ['waec'], subjectIds: ['mathematics'] })).toBe('missing_required');
    expect(checkStudentChoice({ ...ok, subjectIds: [] })).toBe('no_subjects');
    expect(checkStudentChoice({ ...ok, subjectIds: [...core, 'psychology'] })).toBe('unknown_subject');
    expect(
      checkStudentChoice({
        ...ok,
        subjectIds: subjectsFor(['waec'])
          .slice(0, 10)
          .map((s) => s.id),
      }),
    ).toBe('too_many_subjects');
    expect(checkStudentChoice({ ...ok, region: 'Alberta', subjectIds: core })).toBe('unknown_region');
  });

  it('works out the subjects and required subjects of a set of exams', () => {
    expect(subjectsFor(['sat']).map((s) => s.id)).toEqual(['english-language', 'mathematics']);
    expect(requiredSubjects(['waec', 'jamb'])).toEqual(['english-language', 'mathematics']);
    expect(requiredSubjects(['jamb'])).toEqual(['english-language']);
    expect(missingRequired(['jamb'], ['physics'])).toEqual(['english-language']);
    expect(missingRequired(['ap'], ['physics'])).toEqual([]);
    expect(examsRequiring(['ap', 'waec'])).toEqual(['waec']);
  });

  it('says what an existing student still needs to add', () => {
    expect(needsProfileUpdate({ country: 'Nigeria', region: null, classId: null, examIds: ['waec'] })).toBe('class');
    expect(needsProfileUpdate({ country: 'United Kingdom', region: null, classId: 'year-11', examIds: ['gcse-aqa'] })).toBe('region');
    expect(needsProfileUpdate({ country: 'Canada', region: 'Ontario', classId: 'grade-12', examIds: ['provincial'] })).toBe('exam');
    expect(needsProfileUpdate({ country: 'Nigeria', region: null, classId: 'ss3', examIds: ['waec'] })).toBeNull();
  });
});

describe('subjects', () => {
  it('gives subjects stable ids', () => {
    expect(EXAM_SUBJECTS.slice(0, 2).map((s) => s.id)).toEqual(['english-language', 'mathematics']);
    expect(new Set(EXAM_SUBJECTS.map((s) => s.id)).size).toBe(EXAM_SUBJECTS.length);
    expect(EXAM_SUBJECTS.map((s) => s.id)).toEqual(expect.arrayContaining(['statistics', 'commerce', 'general-science', 'german']));
  });

  it('describes how 60 questions split across subjects', () => {
    expect(describeSplit(5)).toBe('5 subjects: 12 questions each');
    expect(describeSplit(7)).toBe('7 subjects: 4 with 9 questions, 3 with 8');
    expect(describeSplit(1)).toBe('1 subject: 60 questions each');
  });
});
