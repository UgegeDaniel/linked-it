# Exam catalogue, class and profile (PR 1a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Sign-up offers every exam students aged 13–20 sit in each country, region and class. Existing students are prompted to add their class (or replace a retired exam). Students edit their country, region, class and exams in Settings › Profile.

**Architecture:**
- `packages/core/src/exams.ts` holds the catalogue as data, plus the functions the web and API share.
- `packages/store` adds `Region` and `Class` to `App Students`.
- The API extends sign-up and adds `GET|PUT /api/student/profile`, and Today gains `profileUpdate`.
- The web splits sign-up's first step into country, region, class and exams; adds the Today card and a Settings Profile section; and groups the tutor's exam picker by country.

**Tech Stack:** TypeScript, Fastify, zod, React, vitest.

**Spec:** docs/superpowers/specs/2026-12-22-exam-catalogue-design.md (PR 1a only; subject requests are PR 1b).

## Global Constraints
- **Data:** the exam IDs, names, classes, regions and subjects are exactly the spec's tables.
- **IDs:**
  - `waec`, `neco`, `jamb`, `bece`, `gabece`, `sat`, `act` and `ap` keep their IDs.
  - `gcse`, `alevel` and `provincial` are `retired: true`.
- **Students are 13–20.** Classes are the spec's "Classes (13–20 only)" lists, and every country has `left-school` ("Left school").
- **Regions:**
  - UK: nation (England, Wales, Northern Ireland, Scotland).
  - US: state (the 50 states plus "District of Columbia").
  - Canada: the 13 provinces and territories.
  - The other countries have no region.
- **Limits:** at most 5 exams; `MAX_STUDENT_SUBJECTS` subjects.
- **Profile saves never change subjects.**
- **Old IDs keep working:** `examName` and `examShortName` work for every ID, retired ones included.
- **CRLF files** (store.ts, store.test.ts, core index.ts, api.ts, styles.css, ui.tsx) are edited with the CRLF helper.

## Review Focus
1. An existing student with `examIds: ['gcse']` and no class: Today shows the prompt, Settings shows "GCSE", and a profile save that keeps `gcse` is rejected (`retired_exam`).
2. A profile PUT naming an exam from another country or region, or a class from another country, gets 400. The student's row is unchanged.
3. Sign-up from an old cached draft with no region or class (the session draft survives a deploy) is sent back to the country step, not to a 400.
4. A Canadian student in Saskatchewan, Grade 12, is offered SAT and AP (no provincial exams). An unknown region gets 400.
5. An adult or a not-yet-approved student calling `/api/student/profile` gets 404.

---

### Task 1: Core catalogue

**Files:**
- Modify: `packages/core/src/exams.ts`
- Test: `packages/core/src/exams.test.ts` (rewrite the country and exam tests; keep `describeSplit`)

**Interfaces:**
- Produces:
  - `EXAM_SUBJECTS`: the 18 subjects plus `statistics`, `commerce`, `financial-accounting`, `christian-religious-studies`, `islamic-religious-studies`, `religious-studies`, `general-science`, `national-values-education`, `business-studies`, `social-studies` and `german`.
  - `interface ClassLevel { id: string; label: string }`
  - `interface Exam { id; name; shortName; body; countries: string[]; regions?: string[]; classes: string[]; subjects: string[]; required: string[]; sittings: string; multipleChoice: 'most'|'some'|'none'; retired?: true }`
  - `interface Country { name; regionLabel?: 'Nation'|'State'|'Province or territory'; regions?: string[] }`
  - `COUNTRIES: Country[]`, in today's order.
  - `EXAMS_LIST: Exam[]`: active and retired, in catalogue order.
  - `classesFor(country: string, region: string | null): ClassLevel[]`
  - `examsFor(country: string, region: string | null, classId: string): Exam[]`: active only.
  - `subjectsFor(examIds: string[]): ExamSubject[]`: the union, in `EXAM_SUBJECTS` order.
  - `requiredSubjects(examIds)`: the union of `required`, kept.
  - `missingRequired(examIds, subjectIds): string[]`
  - `type ProfileError = 'unknown_country'|'region_needed'|'unknown_region'|'unknown_class'|'no_exams'|'too_many_exams'|'unknown_exam'|'retired_exam'`
  - `checkProfile(p: {country; region: string|null; classId: string; examIds: string[]}): ProfileError | null`
  - `checkStudentChoice(p & { subjectIds })`: returns a `ProfileError`, or `'no_subjects'|'unknown_subject'|'too_many_subjects'|'missing_required'`.
  - `needsProfileUpdate(s: {country; region: string|null; classId: string|null; examIds: string[]}): 'class'|'region'|'exam'|null`
  - `ACTIVE_EXAMS_BY_COUNTRY: { country: string; exams: { id; shortName; body }[] }[]` (for the tutor picker).
  - `EXAM_IDS`: every ID, retired included.
  - `examName` and `examShortName` (unchanged signatures).
- Removes: `countrySubjects`, `ALL_EXAMS`, `Country.exams` and `Country.subjects` (their callers move to the above in Tasks 3–4).

- [ ] **Step 1: Write the failing tests** in `exams.test.ts`:
  - `examsFor('Nigeria', null, 'ss2').map(e=>e.id)` equals `['waec','neco','jamb','nabteb']`.
  - `examsFor('Nigeria', null, 'left-school')` contains `waec-private`, `neco-external`, `jamb` and `nabteb`, and not `waec`.
  - `examsFor('United Kingdom','England','year-11')` contains `gcse-aqa`, `gcse-edexcel`, `gcse-ocr`, `gcse-eduqas`, `igcse-cambridge` and `igcse-edexcel`, and not `gcse-wjec`, `gcse` or `national-5`.
  - `examsFor('United Kingdom','Scotland','s5')` contains `higher` and `advanced-higher`.
  - `examsFor('United States','New York','grade-11')` contains `regents`; for `'Texas'` it doesn't.
  - `examsFor('Canada','Saskatchewan','grade-12').map(e=>e.id)` equals `['sat','ap']`.
  - `examsFor('Canada','Alberta','grade-12')` contains `alberta-diploma`.
  - `classesFor('Canada','Quebec')[0].id` is `secondary-2`; `classesFor('Ghana', null)` starts with `jhs-1`.
  - `checkProfile` returns each `ProfileError`:
    - a region for Nigeria gives `unknown_region`;
    - no region for the UK gives `region_needed`;
    - `examIds: ['gcse']` gives `retired_exam`;
    - six exams give `too_many_exams`.
  - `checkStudentChoice({country:'Nigeria',region:null,classId:'ss3',examIds:['waec'],subjectIds:['mathematics']})` is `'missing_required'`.
  - `missingRequired(['jamb'], ['physics'])` equals `['english-language']`.
  - `needsProfileUpdate`:
    - `{classId:null}` gives `'class'`;
    - a UK student with `region:null` gives `'region'`;
    - `examIds:['provincial']` with a class gives `'exam'`;
    - a complete one gives `null`.
  - Integrity:
    - every exam's subjects and required subjects are in `EXAM_SUBJECTS`;
    - required ⊆ subjects;
    - every exam's classes exist in each of its countries' class lists;
    - every exam's regions exist in its countries' regions;
    - IDs are unique;
    - `examName('gcse')` is `'GCSE'`.
- [ ] **Step 2: Run** `cd packages/core && npx vitest run src/exams.test.ts`. Expected: FAIL (the functions are missing).
- [ ] **Step 3: Implement** the catalogue from the spec's tables and Classes and Regions sections. Class IDs are kebab-case labels (`ss2`, `year-11`, `s5`, `grade-12`, `secondary-2`, `jhs-1`, `cegep`, `left-school`).
  - An exam applies to a student when the student's country is in `countries`, and (`regions` is absent, or the region is in it), and `classes` includes the class.
  - SAT and AP list Canada with no regions.
- [ ] **Step 4: Run** the core tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(core): exam catalogue by country, region and class`.

### Task 2: Store region and class

**Files:**
- Modify: `packages/store/src/store.ts` (`Student` gains `region: string | null` and `classId: string | null`; `App Students` gains `Region` and `Class` at the end of the header)
- Test: `packages/store/src/store.test.ts`

**Interfaces:**
- Produces: `Student.region` and `Student.classId`. A blank cell reads as `null`.

- [ ] **Step 1: Write a failing test** "keeps a student's region and class, and reads them as unset in older rows". It inserts a student with `region: 'England'` and `classId: 'year-11'`, reloads, and expects both back. A row written with the old header reads `null` for both.
- [ ] **Step 2: Run** `cd packages/store && npx vitest run`. Expected: FAIL.
- [ ] **Step 3: Implement.** Also add `region: null, classId: null` wherever a `Student` is built in `apps/api` (tsc finds them) and in `apps/api/src/test-fixtures.ts`.
- [ ] **Step 4: Run** `pnpm -r exec tsc --noEmit` and the store tests. Expected: PASS.
- [ ] **Step 5: Commit** `feat(store): a student's region and class`.

### Task 3: API

**Files:**
- Modify:
  - `apps/api/src/student-routes.ts` (the details body gains `region` and `classId`; the new `checkStudentChoice`; `summary` returns `region` and `classId`; `GET|PUT /api/student/profile`)
  - `apps/api/src/student-test-service.ts` (`studentToday` returns `profileUpdate`)
  - `apps/api/src/tutor-routes.ts` (tutor sign-up accepts active exam IDs only; existing rows untouched)
- Test: `apps/api/src/profile.test.ts` (new); update the existing sign-up tests that post details to send `region: null, classId: 'ss3'`.

**Interfaces:**
- Consumes: Task 1's `checkProfile`, `checkStudentChoice`, `needsProfileUpdate`, `missingRequired` and `EXAMS_LIST`; Task 2's fields.
- Produces:
  - `GET /api/student/profile` → `{ country, region, classId, examIds, profileUpdate: 'class'|'region'|'exam'|null, missingRequired: string[] }`.
  - `PUT /api/student/profile` `{ country, region: string|null, classId, examIds }` → the same shape. On failure it returns 400 `{ error: ProfileError }`.
  - Both are for approved students only (`requireStudent`); anyone else gets 404 `not_found`. The PUT is rate-limited to 20 a minute.
  - Today gains `profileUpdate`.

- [ ] **Step 1: Write the failing tests** in `profile.test.ts`:
  - An existing student (fixture, no class) gets `profileUpdate: 'class'` on `/api/student/today` and on GET profile.
  - The PUT `{country:'Nigeria',region:null,classId:'ss3',examIds:['waec','jamb']}` returns `profileUpdate: null` and `missingRequired` equal to the required subjects the fixture student lacks. Their settings `subjectIds` are unchanged.
  - The PUT with `examIds:['gcse']` for the UK gives 400 `retired_exam`. With `classId:'year-11'` for Nigeria it gives 400 `unknown_class`. Each time the row is unchanged.
  - A student whose row has `examIds:['gcse']`, region England and class Year 11 gets `profileUpdate: 'exam'`.
  - An adult gets 404 on GET and PUT. An unapproved student gets 404.
  - Sign-up details with `region:'Alberta'` for Nigeria gives 400 `unknown_region`. A valid UK sign-up saves `region` and `classId`.
- [ ] **Step 2: Run** `cd apps/api && npx vitest run src/profile.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement.** Use zod: `region: z.string().max(60).nullable()`, `classId: z.string().max(40)`, `examIds: z.array(z.string().max(40)).min(1).max(5)`.
- [ ] **Step 4: Run** the whole API suite. Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): region and class at sign-up, and the student's profile`.

### Task 4: Web

**Files:**
- Modify:
  - `apps/web/src/api.ts` (`StudentSignup` gains `region` and `classId`; `studentDetails` body; `studentProfile` and `setStudentProfile`; `StudentToday.profileUpdate`)
  - `apps/web/src/screens/Student.tsx`: S2 asks country, then region (shown only when the country has regions, labelled by `regionLabel`), then class, then exams from `examsFor`, grouped by `body`. Changing country or region clears the class and exams. S3 offers `subjectsFor(examIds)`. `stepToFix` sends a draft with a missing region or class to S2.
  - `apps/web/src/screens/StudentTest.tsx`: when `profileUpdate` is set, a card on Today links to `/settings#profile`.
    - `'class'` or `'region'`: "Add your class so we can show the exams you can sit."
    - `'exam'`: "Choose your exact exam: GCSE and A Level now go by board, and Canadian exams by province."
  - `apps/web/src/screens/Settings.tsx`: a Profile section (id `profile`) for students, replacing the read-only Country and Preparing-for rows. It has selects for country, region and class, the exam choices for that class, and one "Save profile" button.
    - When saved, it shows "Saved."
    - When `missingRequired` isn't empty, it shows "{exam} needs {subjects} in your subjects. Ask your tutor to add them." (PR 1b replaces this with the request form.)
  - `apps/web/src/screens/Tutor.tsx`: the exam picker uses `ACTIVE_EXAMS_BY_COUNTRY` with a heading per country.
- Test: `apps/web/src/profile-text.test.ts`, for a new `apps/web/src/profile-text.ts` with:
  - `promptText(update)`;
  - `missingText(examIds, missing)`: "WAEC needs English Language in your subjects."

- [ ] **Step 1: Write the failing `profile-text` tests** (both texts, and the two prompt variants). **Run.** Expected: FAIL.
- [ ] **Step 2: Implement** `profile-text.ts`, then wire the screens. Update the preview mock: `/api/student/profile`, `profileUpdate: 'class'` on Today, and the sign-up draft.
- [ ] **Step 3: Run** `cd apps/web && npx vitest run && npx tsc --noEmit -p .`. Expected: PASS.
- [ ] **Step 4: Preview** at 390px and 1280px: S2 for Nigeria, the UK and Canada; the Today card; Settings › Profile with a save; the tutor sign-up exam picker. Fix layout problems seen.
- [ ] **Step 5: Commit** `feat(web): country, region and class at sign-up, and the profile in settings`.

## Final checks
- `pnpm -r test`, `pnpm -r exec tsc --noEmit` and `pnpm -r build`.
