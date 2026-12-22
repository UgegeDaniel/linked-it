# Admin drill-down: every card opens its list, every test can be opened

## Why
The admin overview shows counts only. The admin wants to see who is behind each number, and to see each person's tests, down to their answers, so they can tell who is using the app and why a score is low.

## User's words
- "All boxes in admin should be clickable to show more details. Eg I click Tutor I should see all tutors."
- "I want to see test taken by each user."
- Design approved with "go ahead"; the open question (show answers or not) was not answered. **My call:** show answers. That is the only way to see why a score is low, and the admin can already see all progress.

## What the admin gets
| Card | Opens |
|---|---|
| Adults, Students, Tutors, Admins, Not set up | Users, filtered to that type (`/admin/people/<filter>`) |
| Signed up, last 7 days | Users who signed up in the last 7 days |
| Active today / Active, last 7 days | Users active then, most recently active first |
| Tests, last 7 days / Average score, last 7 days | Tests page, last 7 days (`/admin/tests/week`), with the average at the top |
| Tests, all time | Tests page, all time (`/admin/tests/all`) |
| Weekly reports / Morning reminders / Evening nudges | Who each went for, by day, last 7 days (`/admin/emails/<kind>`) |

- **Filtered users list:** the filter shows as a chip at the top; clearing it goes to all users. Search still works.
- **Users list rows:** each row also shows how many tests the person has finished.
- **Tests page:** newest first. Each row shows the person, the date, daily, extra or practice, the subjects, the score and the minutes taken. Tapping a row opens that test.
- **Test page (`/admin/test/<id>`):** who, when, score and time, then every question with their answer, the right answer and the explanation, plus an "only missed" toggle. A link goes back to the person.
- **User page:** a new "Tests" section lists that person's finished tests the same way, each opening the test page.

## Rules
- The counts on the cards and the lengths of the lists they open come from the same server code, so they always match. Days are Lagos days, as on the overview.
- The admin's views only read. Opening a test never grades it, finalises it or closes its window for answers made offline, unlike the learner's own results page. Only finished tests (submitted and marked) are listed or opened; any other id gives 404.
- Admin only: every new route uses `requireAdmin`.
- Nothing new is logged. No email addresses appear in the email list; it shows the person's name only.

## Approaches
1. **Filters as paths, lists from the server (chosen).** The app's router matches paths only, with no query strings. The server returns the user groups and test rows, so the counts and lists share one definition.
2. **Filter on the client.** Less API, but "active today" in Lagos time would be computed twice and could drift from the card.
3. **One "explore" page with every filter.** More flexible, but it isn't what was asked: a card should open its own list.

## Left to the builder
Copy wording, exact layout, and whether the tests list pages (a cap of the newest 500 rows is fine at this app's size).
