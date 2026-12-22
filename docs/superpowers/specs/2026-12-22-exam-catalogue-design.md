# Exam catalogue, class and profile: design

Part 1 of 3. Part 2 suggests exams on Today. Part 3 adds the admin question-bank page, which shows each exam by subject and year. Both build on this part.

## Why

Students sit many more exams than the 11 the app lists today. Sign-up should offer every exam that students aged 13–20 sit, with the subjects each exam really sets. This matters most in Nigeria, the UK, the US and Canada. Knowing each student's class (and where they live, where exams differ by region) lets the app:
- suggest the exams they qualify for (part 2);
- show the admin which papers the question bank still lacks (part 3).

## Goals
- A catalogue in `packages/core` of the exams for each country, built from the exam bodies' own pages. For each exam it holds:
  - who sets it;
  - the classes that sit it (including the year before, for preparation);
  - the subjects it sets, as app subjects;
  - its sittings;
  - whether it has multiple-choice questions.
- Sign-up asks for country, then region where exams differ (UK nation, US state, Canadian province), then class, then exams. Only the exams for that country, region and class are offered. The student then chooses from the subjects those exams set.
- Students who signed up before this see a prompt on Today until they add the missing details (class, plus region where needed). The prompt also appears if one of their exams has been retired.
- Settings gets an editable Profile section: country, region, class and exams. Changes save straight away, including for under-18s (the user's call).
- Tutors choose from the same catalogue, grouped by country. Parent emails and every page use the catalogue's exam names.

## Non-goals
- Suggesting exams on Today (part 2) and the admin coverage page (part 3).
- New question-bank content. New subjects may have no questions yet; Today already says "There are no questions for your subjects yet".
- Exam tiers (GCSE Foundation/Higher), exam papers and exam dates. Tiers and papers matter only to the coverage page.
- Nigerian languages (Yoruba, Igbo, Hausa), Arabic and trade subjects: these come later.
- The IB Diploma: it is common in all four countries, but its subject list still needs research.

## Anti-goals
- **Don't change a student's subjects by surprise.** A profile save never changes subjects. Subjects change only through a subject request that a tutor, an admin or a parent approves (the user's call; see Subject requests).
- **Don't lock existing students out.** Old exam IDs stay readable. `gcse`, `alevel` and `provincial` become retired exams: still shown by name, not offered to anyone new, and the Today prompt asks the student to choose the exact exam (the GCSE board, the province's exam).

## Constraints
- **Students are 13–20** (`STUDENT_MIN_AGE`, `ADULT_MIN_AGE`). Exams for younger children are left out: Common Entrance, KS2 SATs, Alberta Grade 6 PATs.
- **The question bank is organised by app subject.** An exam's subject is stored as an app subject. AP Calculus BC and AQA GCSE Maths both map to Mathematics; questions still carry their source label ("AQA GCSE, 2019").
- **At most 5 exams per student** (unchanged), and at most `MAX_STUDENT_SUBJECTS` subjects.
- **New sheet columns** on `App Students`: `Region` and `Class` (blank means not set). The header-upgrade path adds them.
- **The catalogue copies no exam content**: it holds only names, classes and subject lists.

## Approaches
1. **Catalogue in code, exams by country and region (chosen).** It is plain data in `packages/core`, so it is easy to test and the web, API and admin pages share it. Updating it takes a deploy, which is fine for lists that change once a year.
2. **Catalogue in a sheet tab the admin edits.** Exams could be added without a deploy. But the lists need care (subject mappings, classes), the sheet has no validation, and every page would depend on parsing it at start-up.
3. **Free-text exams.** Students type their exam. This is quick, but suggestions and coverage become impossible.

## Data (in `packages/core/src/exams.ts`)
- **App subjects** (`EXAM_SUBJECTS`): today's 18, plus Statistics, Commerce, Financial Accounting, Christian Religious Studies, Islamic Religious Studies, Religious Studies, General Science, National Values Education, Business Studies, Social Studies and German.
- **`Country`**: `{ name, regionLabel?: 'Nation' | 'State' | 'Province or territory', regions?: string[], classes: (region?) => ClassLevel[] }`.
- **`ClassLevel`**: `{ id, label, typicalAge }`. Every country also has "Left school" for leavers and resitters aged up to 20.
- **`Exam`**: `{ id, name, shortName, body, countries: string[], regions?: string[], classes: string[], subjects: string[], required: string[], sittings: string, multipleChoice: 'most' | 'some' | 'none', retired?: true }`. One exam can serve several countries; SAT and AP each keep a single ID.
- **Today's IDs keep their meaning, so no data migration** (my call):
  - `waec` becomes WASSCE (school). The private-candidate sitting is the new `waec-private`.
  - `neco` becomes SSCE Internal. The new ID is `neco-external`.
  - `jamb`, `bece`, `gabece`, `sat`, `act` and `ap` keep their IDs.
  - Only `gcse`, `alevel` and `provincial` are retired.
- **Functions**:
  - `examsFor(country, region, classId)`: the exams to offer, in catalogue order.
  - `subjectsFor(examIds)`: the union of those exams' subjects.
  - `checkStudentChoice(country, region, classId, examIds, subjectIds)`: replaces today's check.

## Classes (13–20 only)
- **Nigeria and Sierra Leone:** JSS1, JSS2, JSS3, SS1, SS2, SS3, Left school.
- **Ghana:** JHS1–3, SHS1–3, Left school.
- **The Gambia and Liberia:** Grade 7–12, Left school.
- **UK:**
  - England and Wales: Year 8–13.
  - Northern Ireland: Year 9–14.
  - Scotland: S2–S6.
  - Each also has Left school.
- **US and Canada:** Grade 8–12, Left school.
- **Quebec:** Secondary II–V, CEGEP, Left school.

## Regions
- **UK nations:** England, Wales, Northern Ireland, Scotland.
- **US states:** all 50 plus DC. Only the NY Regents depends on the state today.
- **Canada:** the 13 provinces and territories.

## The catalogue

"Prep" means the class before the one that sits the exam; it is listed so a student can choose the exam a year early. Subjects are app subject IDs. Required subjects are marked * (English Language and Maths for WASSCE, NECO, NABTEB and BECE, as today).

### Nigeria
| Exam | Body | Classes | Subjects |
|---|---|---|---|
| WASSCE (school) | WAEC | SS1–SS3 | English*, Maths*, Further Maths, Physics, Chemistry, Biology, Agric, Economics, Government, Geography, Literature in English, Civic Ed, Commerce, Financial Accounting, CRS, IRS, History, Computer Science, French |
| WASSCE (private) | WAEC | SS3, Left school | as WASSCE (school) |
| SSCE Internal | NECO | SS1–SS3 | as WASSCE |
| SSCE External | NECO | SS3, Left school | as WASSCE |
| UTME | JAMB | SS2, SS3, Left school | English* (Use of English, the only required one), Maths, Physics, Chemistry, Biology, Agric, Economics, Commerce, Financial Accounting, Government, Geography, History, Literature in English, CRS, IRS, Computer Science, French |
| NBC/NTC | NABTEB | SS1–SS3, Left school | English*, Maths*, Physics, Chemistry, Biology, Economics, Literature in English, Computer Science, Civic Ed, Agric, Geography, CRS, IRS, Government, Further Maths, Commerce |
| BECE | NECO and state boards | JSS2, JSS3 | English*, Maths*, General Science, National Values Education, Business Studies, French, CRS, IRS |

\* required

### Ghana, Sierra Leone, The Gambia, Liberia
Unchanged: WASSCE, BECE and GABECE as today. Classes are added: WASSCE for the senior classes and Left school, BECE/GABECE for the junior classes.

### United Kingdom
| Exam | Regions | Classes | Subjects |
|---|---|---|---|
| GCSE, AQA | England, Wales | Year 9–11, Left school | English Language*, Maths*, English Literature, Statistics, Physics, Chemistry, Biology, Geography, History, Religious Studies, Computer Science, Business Studies, Economics, Psychology, French, Spanish, German |
| GCSE, Pearson Edexcel | England, Wales | Year 9–11, Left school | as AQA, without Economics |
| GCSE, OCR | England, Wales | Year 9–11, Left school | as AQA, without Statistics |
| GCSE, Eduqas | England | Year 9–11, Left school | as AQA, without Statistics, Psychology and Economics |
| GCSE, WJEC | Wales | Year 9–11, Left school | English Language*, Maths*, English Literature, Physics, Chemistry, Biology, Geography, History, Religious Studies, Computer Science, Business Studies, French, Spanish, German |
| GCSE, CCEA | Northern Ireland | Year 10–12, Left school | as WJEC |
| A Level: AQA, Pearson Edexcel, OCR and Eduqas, one exam each | England, Wales (Eduqas: England only) | Year 11–13, Left school | Maths, Further Maths, Physics, Chemistry, Biology, Psychology, Economics, Business Studies, English Literature, English Language, History, Geography, Religious Studies, Computer Science, French, Spanish, German (none required) |
| A Level, WJEC | Wales | Year 11–13, Left school | as above |
| A Level, CCEA | Northern Ireland | Year 12–14, Left school | as above |
| National 5 | Scotland | S3, S4, Left school | English*, Maths*, Physics, Chemistry, Biology, Computer Science, Geography, History, Religious Studies, Business Studies, French, Spanish, German |
| Higher | Scotland | S4, S5, Left school | as National 5, plus Economics and Psychology (none required) |
| Advanced Higher | Scotland | S5, S6 | as Higher (none required) |
| Cambridge IGCSE | all nations | Year 9–11 (NI 10–12, Scotland S3–S4) | English Language, Maths, English Literature, Further Maths, Physics, Chemistry, Biology, Geography, History, Computer Science, Economics, Business Studies, French, Spanish, German, Religious Studies (none required) |
| Pearson Edexcel International GCSE | all nations | as Cambridge IGCSE | as Cambridge IGCSE |
| GCSE (board not chosen), A Level (board not chosen) | — | — | retired: existing students only |

### United States
| Exam | Body | Classes | Subjects |
|---|---|---|---|
| PSAT 8/9 | College Board | Grade 8, 9 | English*, Maths* |
| PSAT 10 | College Board | Grade 10 | English*, Maths* |
| PSAT/NMSQT | College Board | Grade 10, 11 | English*, Maths* |
| SAT | College Board | Grade 10–12, Left school | English*, Maths* |
| ACT | ACT | Grade 10–12, Left school | English*, Maths*, Physics, Chemistry, Biology (the optional Science section) |
| AP | College Board | Grade 9–12 | English Language, English Literature, Maths, Statistics, Computer Science, Physics, Chemistry, Biology, Economics, Psychology, Government, History, Geography, French, Spanish, German (none required) |
| CLEP | College Board | Grade 11, 12, Left school | Maths, English Language, English Literature, Biology, Chemistry, History, Government, Psychology, Economics, French, Spanish, German (none required) |
| Regents | NY State Education Department | New York only: Grade 8–12 | English*, Maths*, Biology, Chemistry, Physics, General Science, History, Geography, French, Spanish, German |

### Canada
| Exam | Regions | Classes | Subjects |
|---|---|---|---|
| Alberta Diploma Exams | Alberta, Northwest Territories, Nunavut | Grade 11, 12 | English Language, Maths, French, Biology, Chemistry, Physics, General Science, Social Studies |
| Alberta Grade 9 PATs | Alberta, Nunavut | Grade 8, 9 | English*, Maths*, French, General Science, Social Studies |
| BC Graduation Assessments | British Columbia, Yukon, Northwest Territories | Grade 10–12 | English* (Literacy), Maths* (Numeracy) |
| Ontario OSSLT | Ontario | Grade 9, 10 | English* |
| Ontario Grade 9 Maths Assessment | Ontario | Grade 8, 9 | Maths* |
| Quebec ministerial exams | Quebec | Secondary III–V | Maths, General Science, History, French, English Language |
| Manitoba Grade 12 tests | Manitoba | Grade 11, 12 | English Language, Maths |
| Nova Scotia Grade 10 exams | Nova Scotia | Grade 9, 10 | English*, Maths* |
| New Brunswick provincial assessments | New Brunswick | Grade 8–10 | English Language, Maths, General Science |
| PEI Grade 9 Maths Assessment | Prince Edward Island | Grade 8, 9 | Maths* |
| SAT, AP | (every province, as in the US) | as in the US | as in the US |
| Provincial exams | — | — | retired: existing students only |

Saskatchewan (Grade 12 exams ended in 2025) and Newfoundland and Labrador (ended in 2023) have no provincial exams. Their students see SAT and AP.

Left-school students: every UK exam that takes resits (GCSE, A Level, National 5, Higher) offers Left school, and so do SAT, CLEP and the Nigerian private sittings. If a country, region and class still have no exams, sign-up says so and lets the student choose their region again (my call).

Sources for these tables: the exam bodies' and ministries' sites, read on 2026-12-22. Points not confirmed from an official page were marked in research and are listed here so they can be checked before launch:
- NECO's full SSCE subject list;
- JAMB's subject list (the syllabus PDF returned a 404);
- NABTEB's business-trade subjects;
- the BECE subject set, which varies by state;
- PEI's Grade 9 assessment, which may have been dropped;
- New Brunswick's Grade 10 assessment.

## Behaviour
- **Sign-up:**
  - The order is country, region (only for the UK, US and Canada), class, exams, subjects.
  - Exams are grouped under the body's name and show their classes ("SS1–SS3"). Retired exams never appear.
  - Subjects are the union of the chosen exams' subjects, with required ones preselected, as today.
- **API:**
  - `POST /api/student/details` gains `region` (nullable) and `classId`.
  - The new `checkStudentChoice` rejects:
    - an unknown country, region or class;
    - a region given where none applies, or missing where one is needed;
    - an exam not offered for that country, region and class;
    - a retired exam;
    - a subject none of the chosen exams sets;
    - a missing required subject (unchanged).
- **Subjects no longer set by any exam** stay, with no warning: they still practise them (my call).
- **Profile:**
  - `GET /api/student/profile` returns `{ country, region, classId, examIds, needsUpdate }`. `needsUpdate` is true when the class is missing, the region is needed but missing, or any exam is retired.
  - `PUT /api/student/profile` takes `{ country, region, classId, examIds }`, validates as above except the subject check, saves, and returns the profile plus `missingRequired: string[]`: the required subjects the student doesn't take.
  - Approved students only. Adults get 404.
- **Today:**
  - Students with `needsUpdate` see a card: "Add your class so we can show the exams you can sit." When a retired exam is the reason, it says "Choose your exact exam (GCSE board / your province's exam)". It links to Settings › Profile.
  - The card stays until `needsUpdate` is false.
- **Settings:**
  - A Profile section has selects for country, region and class, plus the exam picker. One Save button.
  - When `missingRequired` isn't empty, the page says "WAEC needs English Language in your subjects" and links to the change request.
- **Tutors:**
  - The exam picker lists every active exam, grouped by country, then by body.
  - Existing tutor exam IDs stay valid, including retired ones, shown by name.
- **Names:** `examName` and `examShortName` keep working for every ID, retired included, so emails and the admin pages need no change.

## Subject requests (the user's call: students ask, a tutor, admin or parent approves)

Today a student's subjects are set at sign-up and only an admin can change them. The existing change requests carry only questions a day and focus subjects. Subject requests are a separate kind, so the test-change flow and its rules stay as they are.

- **Store:** a new tab `App Subject Requests` holds `{ id, studentId, subjectIds (the full set asked for), reason, status: 'pending' | 'approved' | 'declined' | 'cancelled', createdAt, decidedAt, decidedBy (user ID, or 'parent'), decidedVia: 'tutor' | 'admin' | 'parent' | null }`. A student has at most one pending subject request; a new one cancels the old.
- **Rules:**
  - The set must be subjects the student's chosen exams set.
  - It must include their exams' required subjects and stay within `MAX_STUDENT_SUBJECTS`.
  - A student may make at most 3 subject requests a day.
  - Approving replaces `settings.subjectIds` and drops focus subjects no longer in the set.
  - The approver approves or declines the whole set; there is no editing.
- **Student:**
  - Settings › Profile › Subjects shows their subjects and an "Ask to change subjects" form: tick the set and add a reason.
  - A pending request shows "Waiting for approval", and the student can cancel it.
  - When `missingRequired` isn't empty, the form opens with those subjects ticked.
- **Who can approve:**
  - **Tutor:** the tutor's Requests list shows subject requests from their own students, beside test changes.
  - **Admin:** the user page shows the pending request with Approve and Decline, for any student.
  - **Parent:** for students who needed parent approval (under 18 at sign-up, with an approved parent), the parent is emailed "Tobi asked to change subjects: add Physics, drop Literature". The email links to the existing parent page, which shows the request with Approve and Decline. There is one email per request, and only while the request is pending.
  - Students 18 and over: tutor or admin only.
- **First answer wins:** whoever decides first settles it; anyone deciding later gets "already decided" (409).
- **Access:**
  - A tutor deciding a request for a student who isn't theirs gets 404.
  - A parent token only reaches its own student's request.
  - Students can't approve their own requests.

## Delivery
Two PRs, in order:
- **1a:** the catalogue, class and region, sign-up, the Today prompt, and Settings › Profile with exams, showing `missingRequired`.
- **1b:** subject requests.

## Left to the builder
- Component layout of the region, class and exam steps. Match the existing SignUp step pattern and the 390px design.
- The exact copy on the prompt card, within the meaning above.
- How the API exposes the catalogue to the web (import from `@linkedit/core` directly, as the web already does).

## Testing
- **Core:**
  - `examsFor` for at least: Nigeria SS2, England Year 11, Scotland S5, New York Grade 11, Alberta Grade 12, Saskatchewan Grade 12.
  - `checkStudentChoice` for each rejection.
  - Every catalogue subject is an app subject, and every exam's classes exist in its country.
- **Store:** the Region and Class columns round-trip, and old rows read as blank.
- **API:** sign-up with region and class; the profile GET/PUT, including `needsUpdate`, retired exams, `missingRequired` and 404 for adults.
- **Web:** the prompt card shows and hides; the Profile save. Preview the pages at 390px and on desktop.
