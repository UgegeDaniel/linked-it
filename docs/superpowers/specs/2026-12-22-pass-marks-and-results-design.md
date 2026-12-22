# Pass marks, ratings and results by subject and topic

## Why
Tutors and admins want to know at a glance who is passing and who is at risk, against a mark they choose. Students, tutors and admins all want to see how a student does in each subject and topic.

## User's words (approved with "yes")
- "Let's be able to rate students based on pass marks set by tutor / admin."
- "Let student, tutor and admin see each subject student has tested in with the pass / failure rate for each topic and subject."

## Rules
- **Students only.** Adults keep their existing progress screens.
- **Pass mark, a percentage from 1 to 100.** Resolved most specific first:
  1. the student's mark for that subject;
  2. the student's mark for all subjects;
  3. the admin's default (App Config key `PassMark`, default 50).
- **Who sets them:**
  - Admin: the default, and any student's marks.
  - Tutor: their own students' marks.
  - Students and parents: neither.
- **What counts.** Finished daily and extra tests, on the same answer log the tutor's "Topics they find hard" uses.
- **Score.** For a subject or a topic, the % of its questions answered right.
- **Rating** of a score against its mark:
  - Strong: at least the mark + 15 (capped at 100).
  - Passing: at least the mark.
  - At risk: at least the mark − 10.
  - Failing: below that.
  - None: no answers.
- **Overall.** Rated on all answers against the student's all-subjects mark.
- **Tests passed.** Tests whose score is at least the all-subjects mark, out of tests taken.
- **Topics.** Each topic shows its %, how many answered, and pass or fail against its subject's mark.
- **Window.**
  - Ratings (badges) use the last 30 days.
  - The results view shows the last 30 days by default, with an "All time" toggle.
- **Storage.** A new tab `App Pass Marks`: `StudentID, SubjectID ('' = all subjects), PassMark, SetBy, SetAt`. Removing a mark deletes its row, so the student falls back to the next level.

## Where it shows
| Who | Where |
|---|---|
| Student | History tab: "By subject", with a rating per subject and the topics under each |
| Tutor | Student page: results plus a pass-mark editor (all subjects, and per subject). Home: a rating badge on each student |
| Admin | User page (students): results plus the same editor. Users list: a rating badge on students. Overview: the default pass mark |

## Approaches
1. **Server computes results and ratings from the answer log; the web shows them (chosen).** One definition, the same one "Topics they find hard" uses.
2. **Store ratings in the sheet.** They go stale when a mark changes, and add writes for no gain.
3. **Pass mark per test.** Tests mix subjects, so per-subject marks need answer-level scores anyway.

## Left to the builder
Badge colours from the theme, copy wording, and the layout of the editor.
