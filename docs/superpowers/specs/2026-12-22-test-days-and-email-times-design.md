# Test days and email times

Decided with the user on 2026-12-22. Builds on the Saturday report and reminders (PR #39).

## Why

Learners and the adults around them want control over when tests happen and when emails arrive.
Over-18s run their own schedule; for children, the tutor, the parent and the admin do.

## Goals

- **Test days:** every day, school days (Monday to Friday), or chosen weekdays.
  - Every schedule has at least the admin's minimum number of test days a week. The default is 4, so at most 3 rest days.
- **Email schedule, one per person:**
  - **Morning reminder:** days of the week and a time. Default: every day at 07:00.
  - **Evening nudge:** days and a time. Default: every day at 19:00.
  - **Weekly parent report:** one day and a time. Default: Saturday at 09:00.
  - Reminders go only on days that are both chosen and test days.
- **Who can change what:**

  | Who | Test days | Email schedule |
  |---|---|---|
  | Adult learner | Own, in Settings | Own, in Settings |
  | Student aged 18–20 | No (tutor, parent, admin) | Own, in Settings |
  | Student under 18 | No (tutor, parent, admin) | No (tutor, admin) |
  | Tutor | Their students' (existing page) | Their under-18 students' |
  | Parent (change link) | Their child's | No |
  | Admin | Anyone's | Anyone's |

- **Admin setting:** the admin sets the minimum number of test days (1–7) on the admin page.
- **Adult rest days:** an adult's rest day has no daily quiz. Today shows a rest day, and streaks skip rest days, as they already do for students.

## Non-goals

- Per-email time zones (each person's own time zone is used).
- Minutes other than on the hour.
- Changing who can switch an email off (the existing switches and stop links stay).

## Constraints

- New data goes in new tabs only:
  - **App Email Times:** `UserID, MorningTime, MorningDays, EveningTime, EveningDays, ReportDay, ReportTime, SetBy, SetAt`.
  - **App Config:** `Key, Value`.
- Test days stay in the existing `TestDays` cell, as `every`, `school`, or a weekday list such as `mon,tue,thu,fri,sat`. Older code reads an unknown value as `every`, so nothing breaks.
- A minimum raised later doesn't change existing schedules. A schedule with too few days is refused only when someone next saves it.

## Approach (my calls)

- **Times are whole hours,** 00:00–23:00.
- **Send windows** open at the chosen hour and close 3 hours later for reminders, and 12 hours later for the report (cut off at midnight). If the server was down at the chosen hour, the email still catches up within the window.
- **The report covers the 7 days before the report day:** a Wednesday report covers Wednesday to Tuesday. The full report page uses the same report day.
- **A row in App Email Times appears only once someone changes the defaults.** `SetBy` records who made the change, and Settings shows "Set by your tutor" or "Set by linkedIt" (the admin) when it wasn't the learner.
- **API:**
  - `GET /api/settings` gains `testDays`, `emails`, `emailsSetBy`, `canEditTestDays`, `canEditEmails` and `minTestDays`.
  - `PATCH /api/settings` accepts `testDays` (adults only) and `emails` (adults and 18–20s).
  - The tutor's test route accepts the new test days.
  - The parent change link accepts `testDays`.
  - The admin edit accepts `testDays` and `emails`.
  - `PUT /api/tutor/students/:id/emails` lets a tutor set an under-18 student's emails.
  - `GET/PUT /api/admin/config` reads and sets `{ minTestDays }`.
