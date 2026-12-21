# Admin View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An admin-only area to see every user (sign-up, sign-ins with device and place, last active),
edit a few account details within strict rules, delete accounts, and see progress across the app.

**Architecture:** New sheet data in `packages/store` (two User columns, two tabs). The API records each
sign-in and "last seen" in `app.ts`, and serves `/api/admin/*` from a new `admin-routes.ts`, with the
rules in `admin-service.ts`. The web app adds Admin screens in `screens/Admin.tsx` behind an Admin tab.

**Tech Stack:** TypeScript, Fastify + zod, vitest (`app.inject`), React (own router), Google Sheet store.

**Spec:** `docs/superpowers/specs/2026-12-21-admin-view-design.md`

## Global Constraints

- Every `/api/admin/*` route answers 403 `{ error: 'not_an_admin' }` unless the signed-in user's role is `admin`.
- An admin can't delete themselves or change their own admin flag (400 `cannot_change_self`).
- Email is never editable.
- Never store an IP address or the raw User-Agent. Never send an IP to an outside service.
- Sign-in rows older than 90 days are removed; deleting an account removes its sign-in rows.
- "Today" and "last 7 days" are counted in `Africa/Lagos` (use `localDateKey` from `@linkedit/core`).
- Existing files are CRLF: edit them with the line-ending-preserving helper. Don't run Prettier over existing files.
- New sheet columns are trailing only (the store writes by position).

## Review Focus

1. A student's date-of-birth edit that crosses 18 (parent approval needed or not) must be refused even
   though `ageBand` stays `student`. Test in Task 4.
2. Removing admin from an account with no tutor row and no `ageBand` must be refused (`unusable_account`). Test in Task 4.
3. Granting admin to a student must be refused (`not_for_students`). Test in Task 4.
4. A request with no Vercel location headers must still sign in, with place "Unknown". Test in Task 2.
5. An unknown or unparseable User-Agent gives "Unknown device", never a crash. Test in Task 2.

---

### Task 1: Store: sign-in and admin log data

**Files:**
- Modify: `packages/store/src/store.ts`
- Test: `packages/store/src/store.test.ts`

**Interfaces:**
- Produces:
  - `User.lastSignInAt: Date | null`, `User.lastSeenAt: Date | null`. These are new trailing App Users columns `LastSignInAt` and `LastSeenAt`.
  - `interface SignIn { id: string; userId: string; at: Date; device: string; place: string }`. Tab `App Sign-ins`, header `['ID','UserID','At','Device','Place']`.
  - `interface AdminLogEntry { id: string; at: Date; adminId: string; userId: string; action: 'edit' | 'delete'; details: string }`. Tab `App Admin Log`, header `['ID','At','AdminID','UserID','Action','Details']`.
  - `store.signIns: Table<SignIn>`, `store.adminLog: Table<AdminLogEntry>`. Both are exported types, registered everywhere `waitlist` is (APP_TABS, fields, constructor, the table list, `loadAppTabs` specs and loads).
- Every place that builds a `User` literal must add `lastSignInAt: null, lastSeenAt: null`: the `app.ts` sign-in and the test helpers. `pnpm typecheck` finds them.

- [ ] **Step 1: Write failing tests** in `store.test.ts`:
  - `'keeps last sign-in and last seen times on users'`: insert a user with both dates, sync, reopen from the same `MemorySheetClient`, and expect the dates back. A row written without the two columns reads them back as `null`.
  - `'keeps sign-ins and the admin log'`: insert one of each, then sync and reopen. Expect equal records.
- [ ] **Step 2:** Run `pnpm --filter @linkedit/store test`. Expected: FAIL (the properties don't exist).
- [ ] **Step 3:** Implement the interfaces above. Dates use the existing `date()` and `parseDate()` helpers.
- [ ] **Step 4:** Run `pnpm --filter @linkedit/store test` and `pnpm typecheck`; fix the `User` literals the typecheck reports. Expected: PASS.
- [ ] **Step 5:** Commit `feat(store): keep sign-ins, last seen and an admin log`.

### Task 2: API: record sign-ins, device, place and last seen

**Files:**
- Create: `apps/api/src/sign-ins.ts`, `apps/api/src/sign-ins.test.ts`
- Modify: `apps/api/src/app.ts` (sign-in callback, `requireUser`), `apps/api/src/accounts.ts`, `apps/web/vercel.json`
- Test: `apps/api/src/app.test.ts`

**Interfaces:**
- Consumes: Task 1 types.
- Produces (in `sign-ins.ts`):
  - `describeDevice(userAgent: string | undefined, model?: string | undefined): string`
  - `describePlace(headers: Record<string, string | string[] | undefined>): string`
  - `recordSignIn(store: Store, user: User, headers: Record<string, string | string[] | undefined>, now: Date): void`. It sets `user.lastSignInAt` and `lastSeenAt` and saves the user. It inserts a `SignIn` with `id: store.newId()`. At most once per 24 hours (a module-level timestamp), it removes sign-ins older than 90 days.
  - `touchLastSeen(store: Store, user: User, now: Date): void`. It saves only when `lastSeenAt` is null or more than 1 hour old.

- [ ] **Step 1: Write failing tests** in `sign-ins.test.ts`:
  - `describeDevice` cases:

    | User-Agent | Model | Result |
    |---|---|---|
    | iPhone Safari UA | | `'iPhone, Safari'` |
    | Android Chrome UA | | `'Android phone, Chrome'` |
    | Android Chrome UA | `'"Infinix X6833B"'` | `'Infinix X6833B, Chrome'` (client-hint quotes stripped) |
    | iPad UA | | `'iPad, Safari'` |
    | Windows Edge UA | | `'Windows computer, Edge'` |
    | Mac Chrome UA | | `'Mac, Chrome'` |
    | `undefined` | | `'Unknown device'` |
    | `'curl/8'` | | `'Unknown device'` |

    Also: Android Firefox gives `'Android phone, Firefox'`, and Samsung Internet gives `'Android phone, Samsung Internet'`. Edge must be detected before Chrome, and Chrome before Safari.
  - `describePlace`:
    - `{ 'x-vercel-ip-city': 'Lagos', 'x-vercel-ip-country': 'NG' }` gives `'Lagos, Nigeria'`. The country name comes from `new Intl.DisplayNames(['en'], { type: 'region' })`.
    - A URL-encoded city `'S%C3%A3o%20Paulo'` with `'BR'` gives `'São Paulo, Brazil'`.
    - The country alone gives `'Nigeria'`.
    - `{}` gives `'Unknown'`.
    - A malformed `%` value falls back to the raw text and doesn't throw.
  - `touchLastSeen`: no save when the last one was 59 minutes ago. Sets and saves after 61 minutes.
  - `recordSignIn` removes a 91-day-old row and keeps an 89-day-old row.
- [ ] **Step 2:** Run `pnpm --filter api test -- sign-ins`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `sign-ins.ts` with plain regexes, and no new dependency.
- [ ] **Step 4:** Wire it in:
  - In the `/auth/google/callback` handler, call `recordSignIn(store, user, req.headers, new Date())` before setting the cookie. Pass `req.headers['sec-ch-ua-model']` through `describeDevice` via the headers.
  - In `requireUser`, after finding the user, call `touchLastSeen(store, user, new Date())`.
  - In `deleteAccount`, add `store.signIns.remove((s) => s.userId === userId)`.
- [ ] **Step 5:** Add `"headers": [{ "source": "/(.*)", "headers": [{ "key": "Accept-CH", "value": "Sec-CH-UA-Model, Sec-CH-UA-Platform" }] }]` to `apps/web/vercel.json`, keeping the existing rewrites.
- [ ] **Step 6: Test** in `app.test.ts`, `'touches last seen on a signed-in call'`: make a call with a session cookie and expect `lastSeenAt` to be set. The sign-in callback needs Google, so it's covered by the unit tests above.
- [ ] **Step 7:** Run `pnpm --filter api test` and `pnpm typecheck`. Expected: PASS. Commit `feat(api): record sign-ins with device and place, and when people were last active`.

### Task 3: API: admin overview, users and user page

**Files:**
- Create: `apps/api/src/admin-service.ts`, `apps/api/src/admin-routes.ts`, `apps/api/src/admin.test.ts`
- Modify: `apps/api/src/app.ts` (register), `apps/api/src/learner-routes.ts` (export `knownSubjects` as a module function `knownSubjects(store: Store, ids: string[]): string[]`)

**Interfaces:**
- Produces:
  - `registerAdminRoutes(app, store, requireUser)`, registered in `app.ts` next to the others.
  - `userType(store, user): 'adult' | 'student' | 'tutor' | 'admin' | 'not set up'`. The rules are applied in this order:
    1. `role === 'admin'` gives `'admin'`.
    2. `'tutor'` with a tutor row gives `'tutor'`.
    3. `ageBand === 'adult'` gives `'adult'`.
    4. `ageBand === 'student'` gives `'student'`.
    5. Anything else gives `'not set up'`.
  - `GET /api/admin/overview` returns:
    `{ users: Record<UserType, number>, signUps7d, activeToday, active7d, tests7d, testsAll, averageScore7d: number | null }`
    - Tests are quizzes with `submittedAt` set.
    - The average is `round(100 * sum(correct) / sum(total))` over the last 7 days.
  - `GET /api/admin/users` returns `{ users: AdminUserRow[] }`, sorted by `createdAt` descending.
    `AdminUserRow = { id, name, email, type, createdAt, lastSignInAt, lastSeenAt, lastDevice: string | null, lastPlace: string | null }`, with dates as ISO strings or null.
  - `GET /api/admin/users/:id` returns `AdminUserRow` plus:
    - `{ role, ageBand, dateOfBirth, onboardedAt, isSelf: boolean, hasTutorRow: boolean }`
    - `student: { firstName, parentEmail, consentNeeded, approved: boolean, waitingForApproval: boolean, exams: string[], tutorName: string } | null`
    - `settings: { questionsPerDay, subjectIds } | null`
    - `progress: object | null`: `progress(store, id, now)` for adults, `studentHistory(store, user, now)` for students, otherwise null.
    - `signIns: { at, device, place }[]`: the latest 20, newest first.

    Unknown id gives 404 `{ error: 'not_found' }`.

- [ ] **Step 1: Write failing tests** in `admin.test.ts`, with the same `buildApp` and `newUser` setup as `learner.test.ts`. The helper accepts a role:
  - `'refuses anyone who is not an admin'`: a learner gets 403 `not_an_admin` on all three GETs.
  - `'lists users newest first with their type and last sign-in'`: seed an admin, an onboarded adult and a `SignIn` row. Expect the order, the types, `lastDevice` and `lastPlace`.
  - `'counts the overview'`: seed users, two submitted quizzes in the last 7 days (correct 3 of 4, and 1 of 4) and one older. Expect `tests7d: 2`, `testsAll: 3` and `averageScore7d: 50`.
  - `'shows one user with progress and sign-ins'`: an adult's detail has non-null `progress` and at most 20 `signIns`. An unknown id gives 404.
- [ ] **Step 2:** Run `pnpm --filter api test -- admin`. Expected: FAIL.
- [ ] **Step 3:** Implement. Add `requireAdmin` to `admin-routes.ts`, built on `requireUser` the way `requireTutor` is. The data shaping goes in `admin-service.ts`.
- [ ] **Step 4:** Run `pnpm --filter api test` and `pnpm typecheck`. Expected: PASS. Commit `feat(api): admin overview, users and user page`.

### Task 4: API: admin edit and delete, with the log

**Files:**
- Modify: `apps/api/src/admin-service.ts`, `apps/api/src/admin-routes.ts`
- Test: `apps/api/src/admin.test.ts`

**Interfaces:**
- Produces:
  - `PATCH /api/admin/users/:id`, body (all optional, at least one): `{ admin?: boolean, name?: string (1–80, trimmed), firstName?: string (1–40), dateOfBirth?: 'YYYY-MM-DD', parentEmail?: email, questionsPerDay?: 3–30 int, subjectIds?: string[] (1–10) }`. Returns the same shape as the user page GET.
  - `DELETE /api/admin/users/:id` returns `{ ok: true }`.
  - Error codes (400 unless stated):
    - `cannot_change_self`
    - `not_for_students` (admin granted to a non-adult, non-tutor)
    - `unusable_account`
    - `age_group_change`
    - `invalid_date`
    - `adults_only` (questionsPerDay or subjectIds on a non-adult)
    - `students_only` (firstName or parentEmail on a non-student)
    - `unknown_subjects`
    - 404 `not_found`
- Rules (spec, "Rules"):
  - **Removing admin:** the role becomes `'tutor'` if they have a tutor row, otherwise `'learner'`. If the result would be `'learner'` with a null `ageBand`, refuse with `unusable_account`.
  - **Date of birth:** compute `ageBand(dob, todayLagos)` and `needsParentApproval`. Refuse with `age_group_change` if the band differs, or (for students) if `needsParentApproval` differs from the stored date's value. Also refuse a future date or under-13 (`age_group_change`).
  - **Name:** set `user.name`. If a tutor row exists, also set `tutor.fullName`.
  - **Parent email:** set `student.parentEmail`, lowercased. If `consentNeeded && !approvedAt`, set `consentNonce = null`.
  - **Atomicity:** apply nothing unless every field passes. Validate everything first, then write.
  - **Log:** write one `adminLog` row per successful PATCH: `action 'edit'`, and `details` = JSON of `{ field: [old, new] }` for changed fields only. Skip the row if nothing changed. A DELETE logs `action 'delete'` with `details` = JSON `{ name, email }` before calling `deleteAccount`.

- [ ] **Step 1: Write failing tests**, one `it` each:
  - Grants admin to an adult and logs it.
  - Refuses admin for a student (`not_for_students`).
  - Removing admin from a tutor gives role `'tutor'`.
  - Removing admin from an account with no tutor row and no age band gives `unusable_account`.
  - Refuses `cannot_change_self` on PATCH `{admin:false}` and on DELETE of self.
  - An adult's date of birth within adult range saves. Moving it to age 16 gives `age_group_change`.
  - A student aged 19 (no parent approval) edited to age 17 gives `age_group_change`.
  - A parent email change on a waiting student clears `consentNonce`.
  - `questionsPerDay` on a student gives `adults_only`.
  - An unknown subject gives `unknown_subjects`, and nothing else in the same body was saved.
  - A tutor's name edit also changes `tutors.fullName`.
  - DELETE removes the user, their quizzes and their sign-ins, and logs `delete` with name and email.
- [ ] **Step 2:** Run `pnpm --filter api test -- admin`. Expected: the new tests FAIL.
- [ ] **Step 3:** Implement `editUser(store, admin: User, target: User, body, now): { error?: string }` and `deleteUserAsAdmin(store, admin, target, now)` in `admin-service.ts`; the routes parse the body with zod and map errors.
- [ ] **Step 4:** Run `pnpm --filter api test` and `pnpm typecheck`. Expected: PASS. Commit `feat(api): admins can edit and delete accounts, with a log`.

### Task 5: Web: Admin screens and tab

**Files:**
- Create: `apps/web/src/screens/Admin.tsx`
- Modify: `apps/web/src/api.ts`, `apps/web/src/ui.tsx`, `apps/web/src/App.tsx`, `apps/web/src/art.tsx`, `apps/web/src/screens/Settings.tsx`, `apps/web/src/styles.css`
- Test: `apps/web/src/routing.test.ts` (if `artFor` or routing helpers change)

**Interfaces:**
- Consumes: Task 3 and 4 response shapes. Mirror them as TS types in `api.ts`: `AdminOverview`, `AdminUserRow`, `AdminUser`. Add `api.adminOverview()`, `api.adminUsers()`, `api.adminUser(id)`, `api.adminEditUser(id, body)` and `api.adminDeleteUser(id)`.
- Produces:
  - Routes, for `me.role === 'admin'` only, matched before the tutor and learner screens: `/admin` (`AdminOverviewScreen`), `/admin/users` (`AdminUsersScreen`) and `/admin/users/:id` (`AdminUserScreen`).
  - Tab: `setAdminTab(on: boolean)` in `ui.tsx`. It's a module flag that `App` sets from `me.role` after loading `me`. When it's set, `TabBar` adds `{ to: '/admin', label: 'Admin', icon: Icon.shield }` before Settings in whichever tab set it shows. Add `Icon.shield`, a 22px stroke icon.

- [ ] **Step 1:** Overview screen:
  - Stat tiles using the existing `.stats` grid: users by type, sign-ups in 7 days, active today and in 7 days, tests in 7 days and in all, and the average score in 7 days (shown as "–" when null).
  - A "See all users" link.
- [ ] **Step 2:** Users screen:
  - A search input filtering by name or email on the client.
  - Each row is a card link showing name, email, a type pill, "Signed up {date}", and "Last sign-in {date and time}, {device}, {place}" or "Last sign-in: Not yet".
  - Dates use `toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })`.
- [ ] **Step 3:** User screen:
  - **Details.** For students, show first name, parent email, approval status, exams and tutor.
  - **Progress.** Reuse the visual pieces already used by Progress and History where it's simple; otherwise show the key numbers as stat tiles.
  - **Sign-ins.** A list of when, device and place.
  - **Edit form.** One Save button.
    - An Admin switch, disabled with a note when `isSelf`.
    - Name, plus First name and Parent email for students.
    - Date of birth.
    - Questions per day (`Stepper` 3–30) and subjects (checkboxes from `api.subjects()`) for adults only.
    - Students get a link "Change their daily test" to `/students/:id`.
    - Tutors without `hasTutorRow` get the note "No tutor sign-up yet, so they have no code".
    - Error codes map to plain sentences.
  - **Delete.** Uses `useConfirm` with a typed-name field. If `useConfirm` can't take an input, add an optional `typeToConfirm?: string` to `ConfirmOptions` that disables Confirm until the typed text matches. On success, go to `/admin/users`. The button is hidden when `isSelf`.
- [ ] **Step 4:** In `art.tsx`, `/admin...` gets the `data` doodle.
- [ ] **Step 5:** Add one line to Settings under the account details: "We keep the time, device and rough location (city) of each sign-in for 90 days, to keep your account safe." The owner must review this wording.
- [ ] **Step 6:** Run `pnpm typecheck`, `pnpm test` and `pnpm --filter web build`. Expected: PASS.
- [ ] **Step 7:** Add `/api/admin/*` responses to the preview mock. Screenshot `/admin`, `/admin/users` and `/admin/users/:id` at 480px, and the sidebar at 1280px. Check that a non-admin never sees the tab.
- [ ] **Step 8:** Commit `feat(web): admin overview, users and user page`.

### After the plan

- **Location headers:** after deploy, sign in once and check the admin user page. If the place says "Unknown", Vercel isn't forwarding its location headers to Fly. That's a follow-up: an offline city database on Fly. Report it to the owner rather than guessing.
- **No rollback:** deploying adds the new sheet columns and tabs. Older code refuses a sheet with unknown trailing User columns, so don't roll back past this without removing them.
