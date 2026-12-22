# Saturday parent report and reminder emails

Issues #16 and #17. Design screens: P2 Saturday progress email, 13 Settings (reminder switches), and the
full report page that L2 WhatsApp links to.

## Why

Parents approve a child's account on the promise of "a progress email to you every Saturday"
(the consent email says so), and they have no account: the email is how they keep trusting the app.
Learners already have morning reminder and evening nudge switches, on by default, that send nothing.
Both exist to bring people back to the daily test.

## Goals

- **Saturday report (P2).** At 9:00 on Saturday in the student's time zone, every student with an
  approved parent email gets one email to that parent, laid out as P2:
  - Subject: "Tobi's week: 5 tests, 65% average".
  - Opening: tests taken of the week's test days, and how scores moved ("went up from 62% on
    Monday to 69% on Friday").
  - Overdue tests that carry over, named by weekday.
  - A day strip: each day's daily-test score, "Missed" for a test day with none, nothing for a
    day that isn't a test day.
  - Each subject: this week's score and its change against the week before ("up 6", "same", "down 3").
  - "To practise next": the weakest topic (`hardTopics`, first item).
  - "Tutor update": change requests applied this week and changes the tutor made, in words
    ("Mr Bello changed Tobi's test to 40 questions on school days").
  - Buttons: "Request a change to Tobi's test" (P3, a fresh parent link) and "See Tobi's full progress".
  - A footer link to stop these emails.
- **Full report page.** "See full progress" opens `/report/:token`: no sign-in, the signed link is the
  permission, the same rules as the P3 parent link (names the student and a keyed hash of the parent's
  email; stops working if the parent changes; lasts 8 days). It shows the email's content plus the
  last four weeks: weekly average and tests taken per week, and each subject's score per week.
- **Morning reminder.** At 7:00 in the learner's time zone, on a day they have a daily test (students:
  their test days; adults: every day), if the switch is on: what today's test is ("60 questions in
  60 minutes: English, Maths, Physics") and a "Start" button to the app.
- **Evening nudge.** At 19:00 in their time zone, on a test day, if the switch is on and today's daily
  test or quiz isn't submitted: "Today's test is still waiting" with the button.
- **Stopping emails.** Every email has a link to stop that kind of email. The link opens a page with
  one "Stop these emails" button (a page and a button, not the link itself, because mail scanners open
  links). Reminders: the button turns that Settings switch off. Report: the parent's choice is kept
  for that student and that parent email; a new parent email starts the report again.
- **Admin overview** shows how many reports, morning reminders and evening nudges were sent in the
  last 7 days.
- **Emails use the theme.** The report and reminders use the student's or learner's theme in light
  mode, as the Themes screen says ("every screen, email … take their colours from the chosen theme").

## Who gets what

- Report: students (`ageBand` student) whose parent has approved (`approvedAt` set) and who have a
  parent email. Not 18–20s who signed up without a parent. Not students whose account is still waiting.
- Reminders: learners who finished sign-up (`onboardedAt`): adults and approved students. Never
  tutors who aren't also learners, accounts waiting for approval, or deleted accounts.
- Weeks where a student had no test day at all (e.g. just signed up on Friday evening) still get a
  report if they had at least one test day; otherwise no report that week.

## Non-goals

- WhatsApp (#32), payments, or any new parent account.
- Changing what's in Settings beyond the existing two switches; no new reminder times.
- A dark-mode email.

## Anti-goals

- An email sent twice because the server restarted, or two emails in one day of the same kind.
- A report to a parent whose child's account was deleted or whose parent email changed.
- Email addresses or names written to logs.

## Approaches

1. **A timer inside the API server (chosen).** The server is one always-on Fly machine; a check every
   5 minutes finds who is due (their local time has passed 7:00, 19:00 or Saturday 9:00), sends, and
   records each send in the sheet. Restarts are safe because sends are recorded; a restart during the
   window still sends late rather than never. No new service or cost.
2. **A scheduled GitHub Action or Fly cron machine calling an endpoint.** Survives a stopped server,
   but adds a secret-protected endpoint and a second moving part, and still needs the same records.
3. **An email service's own scheduling (e.g. a marketing platform).** Means copying learner data and
   parent emails to another company, which the privacy wording doesn't allow.

## How it works (decided)

- **New tab `App Sends`**: `Kind` (`report`, `morning`, `evening`, `report-stopped`), `UserID`
  (the student or learner), `ForDate` (their local date), `Key` (for `report-stopped`: a keyed hash of
  the parent email, as the parent link uses), `At`. A send is recorded only after Gmail accepts it.
  Rows older than 35 days are pruned, except `report-stopped`, which is kept until the student is
  deleted. Deleting an account deletes its rows. A new tab, not new columns, so older code still starts.
- **Windows.** Morning 7:00–10:00, evening 19:00–21:00, report Saturday 9:00–21:00, all local time.
  Outside its window an email is skipped, not sent late.
- **Failures.** A failed send isn't recorded and is retried on the next check, at most 3 times per
  email per day, then dropped with a log line (no address in it).
- **Volume.** At most 100 emails per 5-minute check, report emails first. Gmail allows about 500 a
  day through one account, and parent approval emails must never be crowded out, so scheduled emails
  stop for the day once 350 have been sent (counted from `App Sends`), reports first, then morning,
  then evening. *(My call.)*
- **Duplicates.** A send record is written to the sheet straight away rather than on the store's
  usual spaced-out schedule. A crash in the second between Gmail accepting an email and that write can
  still send it twice after a restart; that rare duplicate is accepted, and is better than a lost
  report. *(My call.)*
- **Tutor changes.** Today a tutor changing a student's test directly records nothing. A new tab
  `App Test Changes` (`ID`, `StudentID`, `By` (the tutor's user id), `Summary`, `At`) gets a row from
  every direct tutor change, so the report can say "Mr Bello changed Tobi's test to 40 questions on
  school days". Requests applied that week (student or parent, including auto-applied ones) come from
  `App Requests`; a request marked superseded doesn't count. A new tab, so older code still starts.
  *(My call.)*
- **Stop links** are signed with the session secret, like the parent link, and never expire.
- **Timer** starts from `server.ts` after the sheet loads, so tests drive the same function with a
  fixed clock and a memory mailer. It doesn't run when SMTP isn't set up (development prints instead).
- **Themes** move from `apps/web/src/theme.ts` to `packages/core` so the API can colour emails.
- **The report's week** is the seven days Saturday to Friday before the send, shown in that order.
  "The week before" is the seven days before that. Overdue tests are the ones the app shows as
  overdue on Saturday morning.

## Left to the builder

- File layout, names, and how the email HTML is assembled (reuse `page()` and `button()` in
  `consent.ts`, made theme-aware).
- The wording of the reminders and of the stop page, in the app's plain style.
- The full report page's layout, from the app's existing cards and the P2 email.
