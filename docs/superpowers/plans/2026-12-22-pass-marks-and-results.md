# Pass marks and results Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tutors and admins set pass marks; students are rated against them; students, tutors and admins see results by subject and topic.

**Architecture:**
- `packages/core` holds the rating rule.
- `packages/store` holds the `App Pass Marks` tab.
- A new `apps/api/src/results-service.ts` computes results from the answer log, with routes for students, tutors and admins.
- The web app gets a shared `SubjectResults` view and a `PassMarks` editor.

**Tech Stack:** TypeScript, Fastify, React, vitest.

**Spec:** docs/superpowers/specs/2026-12-22-pass-marks-and-results-design.md

## Global constraints
- **Students only:** every results and pass-mark route answers 404 `not_found` for a non-student target.
- **Default pass mark:** 50, App Config key `PassMark`. Marks are integers from 1 to 100.
- **Rating:** `strong` ≥ min(100, mark+15); `passing` ≥ mark; `at-risk` ≥ mark−10; else `failing`; `null` with no answers.
- **Window:** `30d` = submitted in the last 30 × 24 h; `all` = everything.
- **One pass per list:** list endpoints (tutor home, admin users) compute ratings in one pass over answers, not once per student.
- **Line endings:** CRLF files are edited with the CRLF helper.

## Review focus
1. A tutor reading or setting another tutor's student's marks or results gets 404.
2. A per-subject mark overrides the student's all-subjects mark, which overrides the default. Removing one falls back.
3. A question removed from the bank does not crash results; its answers are skipped.
4. A student with no tests gets an empty subjects list and a null rating, with no division by zero.
5. Changing the admin default re-rates students who have no own marks, on the next read.

---

### Task 1: Core rating rule and store tab
**Files:**
- Create `packages/core/src/rating.ts`, exported from the core index.
- Modify `packages/store/src/store.ts`.
- Tests: `packages/core/src/rating.test.ts`, and store.test.ts.

**Produces:**
- `DEFAULT_PASS_MARK = 50`.
- `type Rating = 'strong' | 'passing' | 'at-risk' | 'failing'`.
- `rate(percent: number | null, passMark: number): Rating | null`.
- `PassMarkRow { studentId, subjectId, passMark: number, setBy, setAt: Date }`.
- `store.passMarks`, a table on tab `App Pass Marks` keyed by `studentId|subjectId`.
- `deleteAccount` removes the student's rows.

**Steps:**
- [ ] Test the bands at mark 50 (65 → strong, 64 → passing, 50 → passing, 40 → at-risk, 39 → failing, null → null) and at mark 90 (100 → strong, 99 → passing). Watch it fail, implement, pass.
- [ ] Store test: a round-trip of a pass-mark row and its removal. Watch it fail, implement, pass.
- [ ] Commit `feat(store): pass marks and the rating rule`.

### Task 2: API results and pass marks
**Files:**
- Create `apps/api/src/results-service.ts` and `apps/api/src/results.test.ts`.
- Modify learner-routes, tutor-routes, admin-routes and admin-service.

**Produces:**
- `passMarkOf(store, studentId, subjectId?)`.
- `passMarks(store, studentId) → { default: number, all: number | null, subjects: { id, name, passMark: number | null }[] }`.
- `setPassMarks(store, studentId, { all?: number | null, subjects?: Record<id, number | null> }, by, now)`.
- `studentResults(store, studentId, now, range) → { passMark, overall: { percent, answered, rating, testsPassed, testsTaken }, subjects: { id, name, passMark, percent, answered, rating, topics: { name, percent, answered, passed }[] }[] }`, with subjects and topics weakest first.
- `ratingsOf(store, studentIds, now) → Map<id, Rating | null>`, in one pass.

**Routes:**
- `GET /api/student/results?range=30d|all`
- `GET /api/tutor/students/:id/results?range=`
- `GET|PUT /api/tutor/students/:id/pass-marks`
- `GET /api/admin/users/:id/results?range=`
- `GET|PUT /api/admin/users/:id/pass-marks`
- `GET|PUT /api/admin/config` gains `passMark`.

**List changes:** tutor home students and admin user rows gain `rating`.

**Steps (each test first, watched failing):**
- [ ] Results maths: per-subject and per-topic %, ratings, tests passed, the 30d window, a removed question skipped, and a student with no tests.
- [ ] Pass-mark precedence and fallback on removal; the admin default changes ratings.
- [ ] Access:
  - A tutor gets 404 for another tutor's student.
  - Students read only their own results, and get 403 on PUT.
  - An adult target gets 404.
  - Marks outside 1–100 get 400.
- [ ] `rating` on tutor home and admin users.
- [ ] Commit `feat(api): results by subject and topic, and pass marks`.

### Task 3: Web
**Files:**
- Create `apps/web/src/SubjectResults.tsx` (results view and pass-mark editor) and `apps/web/src/rating-text.ts` with its test.
- Modify api.ts, StudentTest.tsx (history), Tutor.tsx (home and student), Admin.tsx (overview default, user page and list badge) and styles.css.

**Steps:**
- [ ] `rating-text` test: labels ("Strong", "Passing", "At risk", "Failing") and the "no tests yet" text. Watch it fail, implement.
- [ ] Wire the screens.
- [ ] Preview at 390px and on desktop.
- [ ] Commit `feat(web): results by subject and topic, ratings and pass marks`.

## Final checks
- `pnpm -r test`, `pnpm -r exec tsc --noEmit` and `pnpm -r build`.
