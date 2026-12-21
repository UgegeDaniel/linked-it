# Admin view: design

Date: 21 December 2026. Approved by the app owner in conversation.

## Why

The owner runs linkedIt and needs one place to see who uses it and to look after accounts: help people
who get stuck, remove test or bad accounts, and see whether people actually use the app.

## What the admin gets

An **Admin** tab, shown only to users whose role is `admin` (set by hand in the App Users sheet for the
first admin). Admins are also the default tutor today, so the admin keeps the tutor tabs and gains this one.

1. **Overview** (the tab's first screen): totals of users by type (adult, student, tutor, admin, and
   "not set up" for accounts with no age group yet or under 13), sign-ups
   in the last 7 days, people active today and in the last 7 days, tests taken (submitted quizzes, all
   kinds) in the last 7 days and in all, and the average score of submitted tests in the last 7 days.
2. **Users**: a searchable list (name or email) of every account, newest sign-up first. Each row: name,
   email, type, signed up, last sign-in (with its device and place), last active. A user with no record
   yet shows "Not yet".
3. **One user's page**:
   - Details: name, email, type, role, age band, date of birth, signed up, last sign-in, last active, onboarded.
     Students also show the parent's email, approval status, exams and tutor.
   - **Edit** (one form, saved together): admin on or off, name, date of birth, the parent's email
     (students), and for adults only, questions per day and subjects. A student's daily test is not edited
     here: the page links to the existing tutor screen for that student (`/students/:id`), which keeps the
     student rules and the tutor and parent change flow. (Owner's decision.)
   - Progress: the same figures the person sees themselves. Adults: the existing progress figures
     (`progress()`). Students: the student history figures (`studentHistory()`). Tutors and admins with no
     learning of their own show no progress section.
   - **Sign-ins**: their last 20 sign-ins, newest first: when, device and approximate place.
   - **Delete**: a confirm modal where the admin types the person's name; uses the existing
     `deleteAccount`.

## Rules

- Every admin endpoint checks on the server that the signed-in user's role is `admin`; anyone else gets 403.
- An admin cannot delete their own account or change their own role from this view, so there is always
  at least one admin.
- Email is not editable: Google sets it again at every sign-in.
- Every edit and delete is written to a new **App Admin Log** sheet tab: when, which admin, which user,
  what (the fields changed with old and new values for edits; for a delete, the name and email). It is
  only written to, never shown in the app for now.
- **Roles: only granting or removing admin.** (Owner's decision.) Becoming a tutor stays the tutor sign-up;
  a tutor's tutor role is not removed here (delete the account instead).
  - Admin can be granted only to an adult (`ageBand` adult) or a tutor: never to a student, since an admin
    is the default tutor and sees students' data. (Builder's call.)
  - Removing admin returns the person to `tutor` if they have a tutor row, otherwise `learner`. It is
    refused when the result would be an account that cannot use the app (a learner with no age group).
    (Builder's call.)
- **Date of birth:** a new date must be valid and keep the person in the same age group (the same
  `ageBand`, and for students the same parent-approval need); otherwise the edit is refused with a
  message. (Owner's decision.)
- **Name:** edits `User.name`; for a tutor, also `Tutor.fullName` (the name students see); for a student,
  `Student.firstName` is shown as its own field and can be edited too, since approval emails use it.
  The delete confirmation asks for `User.name`. (Builder's call.)
- **Parent's email:** changing it does not send an email. If approval is still pending, the old link is
  cancelled (`consentNonce` cleared) so the old address cannot approve; the student sends a fresh one from
  their waiting screen (the existing resend). (Builder's call.)
- Adults' questions per day and subjects use the same checks as the adult settings (3 to 30, adult
  subjects that exist).

## New data

Two new trailing columns on App Users, appended by the existing header upgrade:

- `LastSignInAt`: set at every successful Google sign-in.
- `LastSeenAt`: set on any signed-in API request, at most once an hour per user, so the sheet is not
  written on every call.

Both start empty: there is no record of earlier sign-ins.

A new **App Sign-ins** tab, one row per successful Google sign-in: ID, UserID, At, Device, Place.

- **Device** is worked out from the browser's description of itself (User-Agent), e.g. "Android phone,
  Chrome", "iPhone, Safari", "Windows computer, Edge". On Chromium browsers the app also asks for the
  phone model (the `Sec-CH-UA-Model` client hint, requested with `Accept-CH`), giving e.g. "Tecno Spark 10,
  Chrome". iPhones never give their model. Stored as the short text, not the raw User-Agent.
- **Place** is the approximate city and country from the network, e.g. "Lagos, Nigeria" (owner's
  decision: no GPS, no permission prompt). Mobile data and VPNs can show the operator's city. Only the
  city and country are stored; the IP address is never stored. Requests reach Fly through Vercel's proxy,
  so the source is Vercel's geolocation headers if they reach Fly (`x-vercel-ip-city`,
  `x-vercel-ip-country`), else an offline IP-to-city database on the server from the forwarded client
  address. The builder confirms which works before relying on it; "Unknown" when neither does. No IP is
  sent to any outside service.
- Rows older than 90 days are removed; deleting an account removes its rows.
- Privacy: this is personal data, much of it about minors. The app's privacy wording must say that sign-in
  time, device and approximate place are kept for 90 days for account security and support. Flagged for
  the owner's review.

## Approaches considered

- **Inside the existing app with new `/api/admin/*` routes and screens (chosen).** Reuses sign-in,
  the store, the layout and the progress functions. One deploy.
- A separate admin site: a second login and deploy for one person; no gain.
- Editing straight in the Google Sheet: already possible, but no checks, no log, and easy to break the
  app's data (the app's memory is the master copy and would overwrite sheet edits).

## Non-goals

- Exact (GPS) location.
- Viewing answers or individual questions.
- Sending emails or messages from the admin view.
- Showing the admin log in the app.
- Making the first admin from the app.

## Left to the builder

Screen layout within the app's existing look, API shapes, how search works (client side is fine for the
current number of users), where the Admin tab sits in the tab bar.
