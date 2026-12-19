# Build plan: linkedIt app journey

Source design: the "linkedIt app journey" canvas (32 phone screens). A copy of each screen's source is in
[docs/design/](design/); screen numbers below match the canvas titles.

## What changes from today's code

- **Age rules.** Adult learners are now 21 and over. Students are 13 to 20 (under 18s need a parent's
  approval by email). Under 13 cannot sign up. Today's code treats 18+ as adult and waitlists teens.
- **Roles.** Learner and admin today. The design adds student, tutor and (account-less) parent.
- **Look.** Manrope, cream ground `#F5F1EA`, ink `#0A0F14`, deep teal `#0F3D3E`, teal `#2E6F73`,
  orange `#C6601F`, phone-first with a bottom tab bar.

## Phases

Each phase ends working, tested and runnable; I check in with you between phases.

| # | Phase | Screens | Main pieces |
| --- | --- | --- | --- |
| 1 | **Adult journey** | 01–04, 03b, 05–09, 13 | New look; app router; who-is-signing-up + age routing (21+); subject set-up; question bank (subjects, topics, notes, questions) with seed content; daily timed quiz (one minute a question, split evenly across subjects, missed questions come back after 3/7/14 days, leaving submits); results with review; practice round; progress (streak, accuracy, trend, focus topics); settings, download my data, delete account |
| 2 | Weekly project | 10–12 | Projects and milestones (new one each Monday); GitHub connection that ticks milestones from matching commits; hand-in with self-score rubric; LinkedIn post draft, posted only on Publish |
| 3 | Student sign-up | S2–S5, P1 | Country, exams, subjects (max 9, WAEC needs English and Maths); parent details; consent email with a 7-day signed link; account stays closed until approved; email sending (an SMTP provider; emails are logged to the console in development) |
| 4 | Student daily test | S6–S8, S11, S12 | 60 questions in 60 minutes split across subjects; flagging; overdue carry-over; extra tests; full history; works offline and sends answers on reconnect |
| 5 | Tutors and change requests | S9, S10, T1–T3, P3 | Tutor sign-up and ID verification; tutor codes; default tutor (Daniel Ugege); student and parent change requests; parent's choice wins; 48-hour auto-apply |
| 6 | Saturday parent report | P2 | Weekly email job with scores, missed days, subject changes and tutor updates |
| 7 | Question pipeline | A1 | Claude drafts original past-paper-style questions tagged with syllabus topics; admin approve / edit / reject; reported questions return to review |

## Storage: the "Daily Assessments" Google Sheet (decided 2026-12-19)

The app keeps all its data in one Google Sheet instead of Postgres.

- **Content tabs the app only reads:** `Repo` (questions; only `Status = Active` reach learners),
  `Study Notes` (a note per question) and `Projects` (labs, milestones, rubric). You keep editing these by hand.
- **Your existing tabs are left alone:** `Attempts`, `Detail`, `Stats`, `Project Log` and `Dashboard`
  stay as they are, so your formulas and dashboard keep working. Your past history can be imported once.
- **New tabs the app writes**, each with a `UserID` column so every learner's rows are separate:
  `App Users`, `App Settings`, `App Quizzes`, `App Answers`.
- **How it stays fast and consistent:** the server loads the tabs into memory at start, answers reads
  from memory, and writes changes through to the sheet one at a time in order. That keeps within Google's
  limit of about 60 requests a minute and stops two saves overwriting each other. It works with **one
  server instance only**; running two would need a real database again.
- **Access:** the server signs in as a Google service account that the sheet is shared with (Editor).
  Anyone else with access to the sheet can read every learner's rows, so share it with no one else.
- **Before phase 3** (under-18s and parents' details) we should look at this choice again.

## Decisions I made (tell me if any are wrong)

- One question bank for both audiences: a **subject** is either an adult track (Data Analysis, Web
  Development, Credit Risk) or an exam subject (Mathematics, Physics…). Only `approved` questions reach learners.
- No new routing library: a small in-house router over the History API is enough for this app.
- Phase 1 sends under-21s to screen 03b; "Continue to student sign-up" shows that student sign-up opens
  soon (and keeps only their email on the waitlist) until phase 3 lands.
- The project card on Today and the Project tab appear in phase 2; phase 1 hides them.
- Morning reminder and evening nudge are saved as settings in phase 1; the emails are sent from phase 3,
  when email sending exists.
- GitHub, LinkedIn and Google Sheet rows in Settings show as "Coming soon" until their phase.

## Open questions (not blocking phase 1)

- **Payments**: the canvas says parents pay when a student only has the default tutor. Which provider, and how much?
- **LinkedIn posting**: posting for a user needs LinkedIn to approve our app. Until then, Publish can open
  LinkedIn's share page with the post filled in. Is that acceptable?
- **Question drafts "in the Repo sheet"** (A1): should drafts live in a Google Sheet, or only in the database?
- **Tutor ID uploads** need file storage. Where should they live in production?
