# Test days and email times: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Let test days be chosen weekdays (with an admin-set minimum), and give each person their own email days and times, edited by the right people.

**Architecture:**
- Core gains a weekday-list form of `TestDays` and an `EmailSchedule` type with defaults.
- The store gains the App Email Times and App Config tabs.
- The API reads the schedule in the scheduler and the report.
- Each role gets an edit route.
- The web gets two shared editors: test days, and email schedule.

**Tech stack:** TypeScript, Fastify, React, vitest, Google Sheet store.

**Spec:** `docs/superpowers/specs/2026-12-22-test-days-and-email-times-design.md`

## Global constraints

- New tabs only:
  - `App Email Times`: `['UserID','MorningTime','MorningDays','EveningTime','EveningDays','ReportDay','ReportTime','SetBy','SetAt']`.
  - `App Config`: `['Key','Value']`.
- `TestDays` cell values: `every`, `school`, or lowercase three-letter weekdays joined by commas, in week order starting Monday.
- Minimum test days: App Config key `MinTestDays`, default 4, range 1–7.
- Times are whole hours `HH:00`. Windows: reminders [hour, hour+3h), report [hour, min(hour+12h, 24:00)).
- Under-18 means the age from `dateOfBirth` is below 18. Students without a date of birth count as under 18.
- Repo conventions:
  - CRLF files are edited with `ed.py`; prettier only on new files.
  - Stage files by name; Conventional Commits with the Co-Authored-By line.

## Review focus

1. A student under 18 must not be able to change their own test days or emails through any route, including `PATCH /api/settings`.
2. A tutor must not set emails for another tutor's student, or for a student aged 18 or over.
3. Raising the minimum must not break a learner's Today, streak or report.
4. A report day other than Saturday: the email week and the page week match.
5. An unknown `TestDays` value from a hand edit is read as `every`.

---

### Task 1: Core: test days and email schedule

**Files:**
- Modify: `packages/core/src/tutor.ts`
- Create: `packages/core/src/schedule.ts` and `schedule.test.ts`
- Export from `packages/core/src/index.ts`

**Produces:**
- `TestDays = 'every' | 'school' | string`
- `WEEKDAYS = ['mon','tue','wed','thu','fri','sat','sun']`
- `testWeekdays(days): Weekday[]`
- `isTestDay(key, days)`, which understands lists
- `parseTestDays(value): TestDays`, which turns an unknown value into `every`
- `checkTestDays(days, min): TestDays | null`, which normalises the order and returns null when there are too few days
- `EmailSchedule { morning: { hour: number; days: Weekday[] }; evening: {...}; report: { hour: number; day: Weekday } }`
- `DEFAULT_SCHEDULE`
- `weekdayOf(key): Weekday`
- `DEFAULT_MIN_TEST_DAYS = 4`

**Tests:**
- `isTestDay` for a list.
- `parseTestDays('nonsense') === 'every'`.
- `checkTestDays('sun,mon,tue,wed', 4) === 'mon,tue,wed,sun'`, and `checkTestDays('mon,tue', 4) === null`.
- `school` counts 5 days, `every` counts 7.

Commit: `feat(core): chosen test days and email schedules`.

### Task 2: Store: two new tabs and lists in TestDays

**Files:** `packages/store/src/store.ts`, `store.test.ts`

**Produces:**
- `EmailTimes { userId; morningHour; morningDays: string; eveningHour; eveningDays: string; reportDay; reportHour; setBy; setAt: Date }` in `store.emailTimes`.
- `ConfigRow { key; value }` in `store.config`.
- `TestDays` is read through `parseTestDays`.
- Deleting an account removes its email times; update `accounts.ts`.

**Test:** both tabs round-trip, and a `TestDays` cell holding `mon,wed,fri,sat` survives a reload.

Commit: `feat(store): email times and app config`.

### Task 3: API: schedule service, scheduler and report

**Files:**
- Create: `apps/api/src/schedule-service.ts` and `schedule.test.ts`
- Modify: `scheduler.ts`, `report-service.ts`, `scheduler.test.ts`, `report.test.ts`

**Produces:**
- `emailSchedule(store, userId): EmailSchedule & { setBy: string | null }`
- `setEmailSchedule(store, userId, schedule, by)`
- `minTestDays(store)` and `setMinTestDays(store, n)`
- `canEditOwnEmails(user, now)`, true for adults and students aged 18 or over
- `isUnder18(user, now)`

The scheduler windows and the report day come from the schedule. `reportFrom` anchors on the person's report day.

**Tests:**
- A morning at 06:00 is sent at 06:05, but not at 09:05.
- A reminder isn't sent on a day missing from its days.
- A Wednesday report goes out Wednesday at its hour and covers Wednesday to Tuesday.
- A report link opened 2 days later shows the same week.

Commit: `feat(api): each person's email days and times`.

### Task 4: API: who can edit

**Files:** `learner-routes.ts`, `tutor-routes.ts`, `tutor-service.ts`, `admin-routes.ts`, `admin-service.ts`, and tests.

**Behaviour:**
- `GET /api/settings` adds `testDays`, `emails`, `emailsSetBy` (`'you' | 'tutor' | 'admin' | null`), `canEditTestDays`, `canEditEmails` and `minTestDays`.
- `PATCH /api/settings`:
  - `testDays` for adults only; otherwise 403 `ask_your_tutor`.
  - `emails` for adults and 18–20s; 403 for under-18s.
  - 400 `too_few_test_days` below the minimum.
- `checkChange` accepts lists and enforces the minimum. The parent change body gains optional `testDays`.
- `PUT /api/tutor/students/:id/emails`: the tutor's own students who are under 18; otherwise 403 or 404.
- Admin `PATCH /api/admin/users/:id` accepts `testDays` and `emails`.
- `GET/PUT /api/admin/config` reads and sets `{ minTestDays }`, from 1 to 7, admins only.

**Tests:** each permission row from the spec's table, plus the minimum.

Commit: `feat(api): who sets test days and email times`.

### Task 5: API: adult rest days

**Files:** `learner-routes.ts`, `quiz-service.ts`, `learner.test.ts`

**Behaviour:**
- On a rest day, `/api/today` returns `{ quiz: null, restDay: true, ... }` and no quiz is created.
- The adult streak passes the test-day rule.

**Test:** an adult on `mon,tue,wed,thu` gets no quiz on Friday, and their streak survives the weekend.

Commit: `feat(api): rest days for adults`.

### Task 6: Web

**Files:**
- `apps/web/src/api.ts`
- Create: `components/Schedule.tsx` with `TestDaysPicker` and `EmailScheduleEditor`
- `screens/Settings.tsx`, `screens/Tutor.tsx` (TestPicker days, the student page's emails, the parent page's days), `screens/Admin.tsx` (user page and overview minimum), and the adult Today screen's rest day
- `styles.css`

**Behaviour:**
- **TestDaysPicker:** Every day / School days / Choose days. Choosing days shows 7 day chips, with "Choose at least N test days" and saving disabled below the minimum.
- **EmailScheduleEditor:**
  - For each email, day chips and an hour select.
  - Read-only with "Set by your tutor" when it can't be edited.
  - For a student with no parent, the report row is hidden.

**Check:** preview the Settings screen as an adult, a student aged 16 and a student aged 19, plus the tutor student page, the parent page and the admin pages, at 390px and desktop.

Commit: `feat(web): choose test days and email times`.

## Final checks

- Run `pnpm -r test`, `pnpm -r exec tsc --noEmit`, `pnpm -r build` and `pnpm audit`. Expected: all pass.
