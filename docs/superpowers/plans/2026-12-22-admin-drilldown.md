# Admin drill-down Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every admin overview card opens the list behind it, and every finished test can be opened, read-only, with its answers.

**Architecture:** The server owns every definition (user groups, finished tests, emails sent) in `admin-service.ts`, and the overview counts reuse them. The web app adds path-based screens in `screens/Admin.tsx`.

**Tech Stack:** Fastify and vitest (api); React, Vite and vitest (web); store in memory over Google Sheets.

**Spec:** docs/superpowers/specs/2026-12-22-admin-drilldown-design.md

## Global constraints
- Every new route starts with `if (!(await requireAdmin(req, reply))) return;`.
- No side effects on read: never call `quizResults`, `grade`, `makeFinal` or `finalizeAbandoned` from admin code.
- A finished test means `submittedAt !== null && correct !== null`. That is the overview's existing rule.
- Lagos day (`ZONE`) for "today", and 7 days as `now - 7 * DAY_MS`, as `overview` does now.
- CRLF files are edited with the CRLF helper; prettier runs on new files only.

## Review focus
1. An unfinished, abandoned or in-progress test id on `/api/admin/tests/:id` gives 404 and leaves the quiz row unchanged.
2. A non-admin (learner, tutor) gets 403 on every new route.
3. A card count equals the length of the list it opens, including at the Lagos midnight edge.
4. A question since removed from the bank still renders ("This question has been removed…").
5. A user with no tests: an empty Tests section, no crash.

---

### Task 1: API: groups, tests and emails lists

**Files:** Modify `apps/api/src/admin-service.ts` and `apps/api/src/admin-routes.ts`. Test: `apps/api/src/admin-drilldown.test.ts` (new).

**Interfaces (produces):**
- `userRow(store, user, now)` adds `groups: ('new' | 'active-today' | 'active-7d')[]` and `testsTaken: number`. `usersList(store, now)`.
- `overview` counts `signUps7d`, `activeToday` and `active7d` from those same groups.
- `finishedTests(store, { userId?, since? }): AdminTestRow[]`, newest first, capped at 500. `AdminTestRow = { id, userId, name, kind, forDate, submittedAt, correct, total, percent, minutes, subjects: string[] }`.
- `adminTest(store, id)`: returns `AdminTestRow & { review: { position, shortName, topicName, prompt, correct, chosenKey, chosenText, answerText, explanation }[] }`, or null when the id isn't a finished test.
- `emailsSent(store, kind, now)`: `{ userId, name, forDate, at }[]`, newest first, for the last 7 days.
- `userDetail` adds `tests: AdminTestRow[]`.
- Routes:
  - `GET /api/admin/tests?range=week|all` returns `{ tests, average }`.
  - `GET /api/admin/tests/:id` returns the test, or 404 `not_found`.
  - `GET /api/admin/emails/:kind` (kind is `report`, `morning` or `evening`; any other is 400) returns `{ sends }`.

**Steps (TDD, each test written and seen failing first):**
- [ ] **Card counts match the lists:** groups match the overview counts (`active-today` uses the Lagos day; a user seen at 23:30 UTC the day before counts as today in Lagos when that is past midnight there).
- [ ] **Tests list:** `testsTaken` and `/api/admin/tests` list finished tests only (an unsubmitted quiz is excluded), newest first, with `range=week` cut at 7 days; `average` equals `overview.averageScore7d`.
- [ ] **Test detail:** `/api/admin/tests/:id` returns the review with chosen and right answers. An unfinished quiz gives 404, and its row (`finalAt`, `correct`) is unchanged afterwards. A removed question renders the removed text.
- [ ] **Emails:** `/api/admin/emails/morning` lists last week's morning sends with the name; `report-stopped` rows never appear; a bad kind gives 400.
- [ ] **Admin only:** a learner gets 403 on all four routes.
- [ ] Run `pnpm --filter api test`; expected: all pass. Commit `feat(api): admin lists behind each overview card`.

### Task 2: Web: clickable cards and the new screens

**Files:** Modify `apps/web/src/api.ts`, `apps/web/src/App.tsx`, `apps/web/src/screens/Admin.tsx` and `apps/web/src/styles.css`. Test: `apps/web/src/admin-filters.test.ts` (new) for the pure filter helper.

**Interfaces (consumes):** Task 1's routes and row shapes.
- `Stat` takes an optional `to` and renders as a `Link` when given one.
- `PEOPLE_FILTERS`: filter id → `{ label, test(row) }` for `adult | student | tutor | admin | not-set-up | new | active-today | active-7d`. `filterUsers(rows, filter, query)` lives in `apps/web/src/admin-filters.ts`.
- Routes: `/admin/people/:filter` → `AdminUsersScreen filter`, `/admin/tests/:range` → `AdminTestsScreen`, `/admin/test/:id` → `AdminTestScreen`, `/admin/emails/:kind` → `AdminEmailsScreen`.
- The user page gains a `UserTests` section.

**Steps:**
- [ ] **Filter helper test:** `filterUsers` with each filter, and with search on top. Watch it fail, then implement.
- [ ] Wire the cards, routes and screens. Users rows show "N tests".
- [ ] Run web tsc and vitest; check with the mock preview at 390px and desktop. Commit `feat(web): open the list behind each admin card`.

## Final checks
- `pnpm -r test`, `pnpm -r exec tsc --noEmit` and `pnpm -r build`: all pass.
