# Saturday Parent Report and Reminder Emails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Send the Saturday parent report (with a full report page), the morning reminder and the evening nudge, each with a way to stop it.

**Architecture:** A pure `runDueEmails(deps, now)` in the API decides who is due, builds the emails, sends, and records each send in a new `App Sends` tab; `server.ts` calls it every 5 minutes. Report data comes from a new `report-service.ts`. Signed links (stop, report) follow `parent-link.ts`. Two React pages serve the links.

**Tech Stack:** TypeScript, Fastify, React/Vite, vitest, Google Sheet store (`packages/store`), nodemailer.

**Spec:** `docs/superpowers/specs/2026-12-21-saturday-report-and-reminders-design.md`

## Global Constraints

- Windows (learner's local time): morning 07:00–10:00, evening 19:00–21:00, report Saturday 09:00–21:00. Outside a window, skip.
- At most 100 emails per run, at most 350 scheduled emails per UTC day counted from `App Sends`; order report, morning, evening.
- A failed send is not recorded; retried on later runs, at most 3 attempts per email per day (memory only).
- Each send record is written to the sheet straight away (`await store.flush()` after insert).
- `App Sends` rows older than 35 days are pruned, except `report-stopped`. Deleting an account removes its `App Sends` and `App Test Changes` rows.
- New data goes in new tabs only, never new columns on existing tabs.
- No email address or name in any log line.
- Signed links use `config.SESSION_SECRET` with a purpose prefix; report links last 8 days (`PARENT_LINK_DAYS`) and die when the parent email changes; stop links never expire.
- Emails use the learner's theme, light palette. Default theme `ember`.
- The report's week: the 7 local days Saturday..Friday before the send; "week before" is the 7 days before that.
- Repo conventions: CRLF files edited with the `ed.py` helper; prettier (`--single-quote --print-width 160`) on new files only; stage files by name; Conventional Commits ending with the Co-Authored-By line.

## Review Focus

- A student whose parent email changed after Saturday's link was sent: report link and report-stopped must not carry over to the new parent.
- A learner in a time zone far from Lagos (e.g. `America/New_York`): windows and "today" use their zone, not the server's.
- Server restarted at 08:00 local after a 07:05 send: no second morning email.
- A student on `school` test days: no morning or evening email on Saturday or Sunday; report still counts only test days.
- A student approved on Thursday with only one test day in the week: report goes out, the day strip shows days before sign-up as blank, not "Missed".

---

### Task 1: Themes in core

**Files:**
- Create: `packages/core/src/themes.ts`, `packages/core/src/themes.test.ts`
- Modify: `packages/core/src/index.ts`, `apps/web/src/theme.ts`

**Interfaces:**
- Produces: `THEMES`, `ThemeId`, `Palette`, `THEME_IDS`, `DEFAULT_THEME` exported from `@linkedit/core`; `emailPalette(theme: string | undefined): Palette` returns the light palette, falling back to `ember` for an unknown id.

- [ ] **Step 1: Write the failing test** `themes.test.ts`: `emailPalette('midnight').primary === '#14213D'`; `emailPalette('nope')` equals `THEMES.ember.light`; every id in `THEME_IDS` has `light.primary` and `light.bg` matching `/^#[0-9A-Fa-f]{6}$/`.
- [ ] **Step 2: Run** `pnpm --filter ./packages/core test` — Expected: FAIL (module not found).
- [ ] **Step 3: Move** the `Palette` interface, `THEMES`, `THEME_IDS`, `DEFAULT_THEME` and `ThemeId` from `apps/web/src/theme.ts` into `packages/core/src/themes.ts` unchanged; add `emailPalette`; re-export from `index.ts`; `apps/web/src/theme.ts` imports them from `@linkedit/core` and re-exports so no web import changes.
- [ ] **Step 4: Run** core tests, `pnpm -r exec tsc --noEmit`, web tests — Expected: PASS.
- [ ] **Step 5: Commit** `refactor(core): share the theme palettes with the API`.

### Task 2: Store tabs `App Sends` and `App Test Changes`

**Files:**
- Modify: `packages/store/src/store.ts`, `packages/store/src/index.ts` (if types are listed), `packages/store/src/store.test.ts`

**Interfaces:**
- Produces:
  - `interface SendRecord { kind: 'report' | 'morning' | 'evening' | 'report-stopped'; userId: string; forDate: string; key: string; at: Date }` — tab `App Sends`, header `['Kind', 'UserID', 'ForDate', 'Key', 'At']`.
  - `interface TestChange { id: string; studentId: string; by: string; summary: string; at: Date }` — tab `App Test Changes`, header `['ID', 'StudentID', 'By', 'Summary', 'At']`.
  - `store.sends: Table<SendRecord>`, `store.testChanges: Table<TestChange>`, registered everywhere `signIns` is.

- [ ] **Step 1: Failing test** in `store.test.ts`: opening a store on an empty `MemorySheetClient` creates both tabs with those headers; a `SendRecord` and a `TestChange` inserted, flushed and reloaded in a new `Store` on the same client come back equal (dates as `Date`).
- [ ] **Step 2: Run** store tests — Expected: FAIL.
- [ ] **Step 3: Add** the specs (`oneOf` for `kind`, default `'morning'`), tables, load order.
- [ ] **Step 4: Run** store tests and typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(store): keep scheduled email sends and tutor test changes`.

### Task 3: Record tutor changes; delete account clears new rows

**Files:**
- Modify: `apps/api/src/tutor-service.ts`, `apps/api/src/accounts.ts`, `apps/api/src/tutor.test.ts`

**Interfaces:**
- Consumes: `store.testChanges`, `store.sends` (Task 2).
- Produces: `describeSetup(setup: { questionsPerDay: number; focusSubjectIds: string[]; testDays: TestDays }): string` exported from `tutor-service.ts`, e.g. `"40 questions on school days"`, `"60 questions every day, more Chemistry"`.

- [ ] **Step 1: Failing tests** in `tutor.test.ts`: after `PUT /api/tutor/students/:id/test` with 40 questions and school days, `store.testChanges.rows` has one row with that student, `by` = the tutor's id, `summary` = `"40 questions on school days"`. Deleting the student's account (`DELETE /api/me`) removes their `testChanges` and `sends` rows.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement** `describeSetup`; `tutorChange` inserts a `TestChange` after `apply`; `deleteAccount` removes `sends` (by `userId`) and `testChanges` (by `studentId`).
- [ ] **Step 4: Run** api tests — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): record tutors' direct test changes`.

### Task 4: Signed report and stop links

**Files:**
- Create: `apps/api/src/email-links.ts`, `apps/api/src/email-links.test.ts`

**Interfaces:**
- Consumes: the keyed-hash approach of `parent-link.ts` (copy its `sign`/`emailKey` pattern with new purpose strings; export `emailKey` from `parent-link.ts` instead of copying it).
- Produces:
  - `reportLinkToken(secret, studentId, parentEmail, issuedAt): string`; `readReportLink(secret, token, now, studentOf): { student: Student } | 'invalid' | 'expired'` — same rules as `readParentLink`, purpose `report-link`.
  - `type StopKind = 'report' | 'morning' | 'evening'`; `stopToken(secret, kind, userId, parentEmail?: string): string`; `readStopToken(secret, token): { kind: StopKind; userId: string; emailKey: string | null } | null` — purpose `email-stop`, no expiry.

- [ ] **Step 1: Failing tests:** report token round-trips; expires after 8 days; `'invalid'` when the student's parent email differs; a parent-link token is rejected by `readReportLink` (purpose separation); stop token round-trips for each kind; a tampered stop token returns `null`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): signed links for the report page and stopping emails`.

### Task 5: Weekly report data

**Files:**
- Create: `apps/api/src/report-service.ts`, `apps/api/src/report.test.ts`

**Interfaces:**
- Consumes: `percentOf`, `isFinal`, `answerLog`, `learnerSettings` (quiz-service); `overdueDays` (student-test-service); `hardTopics`, `tutorOf`, `tutorName`, `describeSetup` (tutor-service); `isTestDay`, `addDays`, `daysFrom`, `localDateKey`, `weekdayName` (core).
- Produces:
```ts
interface ReportDay { date: string; letter: string; score: number | null; state: 'done' | 'missed' | 'rest' | 'before' }
interface ReportSubject { name: string; percent: number | null; change: number | null }
interface WeeklyReport {
  firstName: string; from: string; to: string; // Saturday..Friday date keys
  done: number; of: number; average: number | null; lastWeekAverage: number | null;
  firstScore: { day: string; score: number } | null; lastScore: { day: string; score: number } | null;
  days: ReportDay[]; overdue: string[]; // weekday names
  subjects: ReportSubject[]; practise: { topic: string; subject: string } | null;
  tutorUpdates: string[]; tutor: string;
}
weeklyReport(store: Store, student: User, now: Date): WeeklyReport | null // null when the week had no test day
reportHistory(store: Store, student: User, now: Date, weeks = 4): { from: string; done: number; of: number; average: number | null; subjects: ReportSubject[] }[]
```
- Day state: `before` for days before the student's `onboardedAt` local date, `rest` for non-test days, `done`/`missed` otherwise. Daily scores count only final daily quizzes for that `forDate`. Subject percent = share right of answered questions (daily and extra, final) whose quiz `forDate` is in the week; `change` = percent minus last week's, null if either is null. Tutor updates: `App Requests` rows for the student with `applied` set and `decidedAt` in the week ("Tobi's change applied: …", "Your change applied: …" for `from: 'parent'`) plus `App Test Changes` in the week ("Mr Bello changed Tobi's test to 40 questions on school days").

- [ ] **Step 1: Failing tests** (fixed clock Saturday 2026-12-19 09:30 Lagos): a student with daily tests Mon 62%, Tue 58%, Thu 66%, Fri 70% and none Wed → `done 4`, `days` Sat..Fri with Wed `missed`, `firstScore` Mon 62, `lastScore` Fri 70, `overdue` lists Wednesday; a `school`-days student has Sat/Sun `rest`; a student onboarded Thursday has earlier days `before`; subject change vs last week; a tutor change in the week appears in `tutorUpdates`; a superseded request does not; a week with no test day returns `null`; `reportHistory` returns 4 weeks newest first.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): the weekly report for parents`.

### Task 6: The emails

**Files:**
- Modify: `apps/api/src/consent.ts` (theme-aware `page` and `button`)
- Create: `apps/api/src/scheduled-emails.ts`, `apps/api/src/scheduled-emails.test.ts`

**Interfaces:**
- Consumes: `emailPalette` (Task 1), `WeeklyReport` (Task 5), `Email` (mailer).
- Produces:
  - `page(body: string, palette?: Palette)` and `button(href, label, primary, palette?)` — unchanged output when no palette is passed (existing emails stay as they are).
  - `reportEmail(r: WeeklyReport, to: string, links: { change: string; full: string; stop: string }, palette: Palette): Email` — subject `` `${firstName}'s week: ${done} test${s}, ${average}% average` `` (no average part when null).
  - `morningEmail(name: string, what: string, links: { start: string; stop: string }, palette): Email` — subject "Today's test is ready" (students) / "Today's quiz is ready" (adults) via a `noun: 'test' | 'quiz'` argument.
  - `eveningEmail(name, noun, links, palette): Email` — subject `` `Today's ${noun} is still waiting` ``.
- All text escaped with `escape`; every email has a text part and the stop link.

- [ ] **Step 1: Failing tests:** report email contains the subject format, the day letters with scores, "Missed", overdue weekdays, each subject with "up 6"/"same"/"down 3", the practise topic, the tutor update, all three links, and the palette's primary colour; a name with `<script>` is escaped; morning and evening emails contain their links; `page(body)` with no palette equals the current output for a fixed body.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Run** — Expected: PASS (and existing consent tests unchanged).
- [ ] **Step 5: Commit** `feat(api): Saturday report and reminder emails`.

### Task 7: The scheduler

**Files:**
- Create: `apps/api/src/scheduler.ts`, `apps/api/src/scheduler.test.ts`
- Modify: `apps/api/src/server.ts`

**Interfaces:**
- Consumes: Tasks 2, 4, 5, 6; `mailerFor` result; `studentToday` / `currentSetup` for the morning "what" line; `config.APP_URL`, `config.SESSION_SECRET`.
- Produces:
```ts
interface SchedulerDeps { store: Store; mailer: Mailer; config: Config; log: (msg: string) => void }
runDueEmails(deps: SchedulerDeps, now: Date): Promise<{ sent: number; failed: number }>
startScheduler(deps: SchedulerDeps, everyMs = 5 * 60_000): () => void // returns stop
```
- Due rules per the spec and Global Constraints. Morning "what": students `"${n} questions in ${n} minutes: ${subjects}"`; adults `"${n} questions, about ${n} minutes"`. Links: start = `${APP_URL}/today`, stop = `${APP_URL}/stop/${token}`, report full = `${APP_URL}/report/${token}`, change = `${APP_URL}/parent/${parentLinkToken(...)}`. Report skipped when a `report-stopped` row exists for the student with `key` = `emailKey(parentEmail)`. Prune runs at most once per run. `server.ts` starts it only when `mailerFor` returned a real Gmail mailer.

- [ ] **Step 1: Failing tests** (MemoryMailer, `minWriteGapMs: 0`):
  - Saturday 09:05 Lagos: approved student with parent gets one report to the parent; a second run sends nothing more; a `sends` row exists.
  - 06:59 nothing; 07:01 morning to learners with the switch on, not to those with it off, not to pending students, not to tutors; 10:01 nothing new for someone not yet sent.
  - Evening 19:05: sent only to those whose today's daily quiz isn't submitted.
  - `school` days student: no morning on Saturday.
  - `America/New_York` learner: morning at 12:01 UTC, not at 06:01 UTC.
  - `failNext` mailer: no record, retried next run, gives up after 3 failures that day.
  - Cap: with 360 `sends` rows for today, nothing is sent.
  - `report-stopped` for the current parent blocks the report; after the parent email changes, the report sends.
  - Rows older than 35 days are pruned except `report-stopped`.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**, then wire `startScheduler` in `server.ts` after `buildApp`, stopped in `shutdown`.
- [ ] **Step 4: Run** api tests and typecheck — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): send the Saturday report and reminders on schedule`.

### Task 8: Routes for the links, and the admin count

**Files:**
- Create: `apps/api/src/email-routes.ts`, `apps/api/src/email-routes.test.ts`
- Modify: `apps/api/src/app.ts`, `apps/api/src/admin-service.ts`, `apps/api/src/admin.test.ts`

**Interfaces:**
- Produces:
  - `GET /api/stop/:token` → `{ kind, firstName, stopped: boolean }`; `POST /api/stop/:token` → `{ ok: true }`: morning/evening set the switch off in `App Settings`; report inserts a `report-stopped` row (idempotent). 404 `{ error: 'invalid_link' }` for a bad token or a deleted account.
  - `GET /api/report/:token` → `{ report: WeeklyReport | null, history: ReturnType<typeof reportHistory> }`; 404 invalid, 410 `{ error: 'expired' }`.
  - Both rate-limited like `/api/parent/:token`.
  - `overview()` gains `emails7d: { report: number; morning: number; evening: number }`.
- [ ] **Step 1: Failing tests** for each route and status, and the overview count.
- [ ] **Step 2: Run** — Expected: FAIL.
- [ ] **Step 3: Implement**; register in `app.ts`.
- [ ] **Step 4: Run** — Expected: PASS.
- [ ] **Step 5: Commit** `feat(api): stop-email and report-page links`.

### Task 9: Web pages

**Files:**
- Create: `apps/web/src/screens/Report.tsx` (`ReportPage`, `StopEmails`)
- Modify: `apps/web/src/App.tsx`, `apps/web/src/api.ts`, `apps/web/src/screens/Admin.tsx`, `apps/web/src/routing.test.ts`, `apps/web/src/styles.css`

**Interfaces:**
- Consumes: Task 8 routes.
- Produces: routes `/report/:token` and `/stop/:token` open for anyone, signed in or not (added beside `/parent/` in `redirectFor`); `api.report(token)`, `api.stopInfo(token)`, `api.stop(token)`.
- The report page: the P2 content as cards (day strip, subjects with change, practise, tutor updates) and a "Last four weeks" list; expired and invalid states in the `ConsentFrame` style. The stop page: one sentence naming what stops and a "Stop these emails" button, then "Done. You won't get these emails any more." Admin overview shows the three counts.
- [ ] **Step 1: Failing test** in `routing.test.ts`: `/report/x` and `/stop/x` return no redirect when signed out and when signed in.
- [ ] **Step 2: Run** web tests — Expected: FAIL.
- [ ] **Step 3: Implement**, then check both pages in the preview harness with mock data (desktop and 390px).
- [ ] **Step 4: Run** web tests, typecheck, build — Expected: PASS.
- [ ] **Step 5: Commit** `feat(web): full report page and stopping emails`.

### Task 10: Design copies

**Files:**
- Create: the 29 new `docs/design/*.dc.html` screens from the current design canvas; update the changed `Appearance`, `SExtra`, `Themes`.

- [ ] **Step 1:** Copy the downloaded design files into `docs/design`.
- [ ] **Step 2: Commit** `docs: bring the design screens up to date`.

## Final checks

- Run: `pnpm -r test`, `pnpm -r exec tsc --noEmit`, `pnpm -r build`, `pnpm audit` — Expected: all pass, no vulnerabilities.
- Run the built API against the dev sheet with `SMTP_*` unset: starts, logs "Sheet loaded", the scheduler stays off.
