import type { Palette } from '@linkedit/core';
import { button, escape, page } from './consent.js';
import type { Email } from './mailer.js';
import type { WeeklyReport } from './report-service.js';

// The Saturday report (P2) and the two daily reminders, in the learner's theme (light).

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const and = (items: string[]) => (items.length > 1 ? `${items.slice(0, -1).join(', ')} and ${items.at(-1)}` : (items[0] ?? ''));
const first = (name: string) => name.trim().split(/\s+/)[0] ?? name;

function change(c: number | null): string {
  if (c === null) return '';
  return c > 0 ? `up ${c}` : c < 0 ? `down ${-c}` : 'same';
}

function opening(r: WeeklyReport): string {
  let s = `${r.firstName} took ${r.done} of ${r.of} daily tests this week.`;
  if (r.firstScore && r.lastScore && r.firstScore.day !== r.lastScore.day) {
    const way = r.lastScore.score > r.firstScore.score ? 'went up' : r.lastScore.score < r.firstScore.score ? 'went down' : 'stayed';
    s +=
      way === 'stayed'
        ? ` Scores stayed at ${r.lastScore.score}% from ${r.firstScore.day} to ${r.lastScore.day}.`
        : ` Scores ${way} from ${r.firstScore.score}% on ${r.firstScore.day} to ${r.lastScore.score}% on ${r.lastScore.day}.`;
  }
  return s;
}

function overdueLine(r: WeeklyReport): string | null {
  if (!r.overdue.length) return null;
  const n = r.overdue.length;
  return `${plural(n, 'test')} ${n === 1 ? 'is' : 'are'} overdue (${and(r.overdue)}) and ${n === 1 ? 'carries' : 'carry'} over to next week.`;
}

const dayLabel = (d: WeeklyReport['days'][number]) => (d.state === 'missed' ? 'Missed' : d.score !== null ? String(d.score) : '–');

export function reportEmail(r: WeeklyReport, to: string, links: { change: string; full: string; stop: string }, p: Palette): Email {
  const name = r.firstName;
  const subject = `${name}’s week: ${plural(r.done, 'test')}${r.average !== null ? `, ${r.average}% average` : ''}`;
  const overdue = overdueLine(r);
  const subjects = r.subjects.map((s) => `${s.name} ${s.percent === null ? '–' : `${s.percent}%${s.change !== null ? ` (${change(s.change)})` : ''}`}`);
  const practise = r.practise ? `To practise next: ${r.practise.topic} in ${r.practise.subject}.` : null;

  const text = [
    opening(r),
    overdue,
    `Each day: ${r.days.map((d) => `${d.letter} ${dayLabel(d)}`).join(', ')}`,
    `Subjects: ${subjects.join(', ')}`,
    practise,
    ...r.tutorUpdates.map((u) => `Tutor update: ${u}`),
    `Request a change to ${name}’s test: ${links.change}`,
    `See ${name}’s full progress: ${links.full}`,
    `Stop these weekly emails: ${links.stop}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const cell = (top: string, bottom: string, muted: boolean) =>
    `<td style="text-align:center;padding:6px 2px;width:14%"><div style="font-weight:800;font-size:15px;color:${muted ? p.muted : p.text}">${escape(top)}</div><div style="font-size:12px;color:${p.muted}">${escape(bottom)}</div></td>`;
  const strip = `<table role="presentation" style="width:100%;border-collapse:collapse;margin:14px 0;background:${p.soft};border-radius:12px"><tr>${r.days
    .map((d) => cell(d.state === 'missed' ? 'Missed' : d.score !== null ? String(d.score) : '–', d.letter, d.state !== 'done'))
    .join('')}</tr></table>`;
  const rows = r.subjects
    .map(
      (s) =>
        `<tr><td style="padding:6px 0">${escape(s.name)}</td><td style="padding:6px 0;text-align:right;font-weight:800">${s.percent === null ? '–' : `${s.percent}%`}</td><td style="padding:6px 0 6px 10px;text-align:right;color:${p.muted};font-size:13px">${escape(change(s.change))}</td></tr>`,
    )
    .join('');
  const html = page(
    `<p style="margin:0 0 6px;font-size:13px;color:${p.muted}">${escape(name)}’s week</p>
<p style="margin:0 0 10px;font-size:17px;font-weight:800">${escape(opening(r))}</p>
${overdue ? `<p style="margin:0 0 10px;background:${p.tint};color:${p.tintInk};padding:10px 12px;border-radius:10px">${escape(overdue)}</p>` : ''}
${strip}
<table role="presentation" style="width:100%;border-collapse:collapse;border-top:1px solid ${p.border};margin-bottom:12px">${rows}</table>
${practise ? `<p style="margin:0 0 10px"><b>To practise next:</b> ${escape(`${r.practise!.topic} in ${r.practise!.subject}.`)}</p>` : ''}
${r.tutorUpdates.map((u) => `<p style="margin:0 0 10px"><b>Tutor update:</b> ${escape(u)}</p>`).join('\n')}
<p style="margin:18px 0 8px">${button(links.change, `Request a change to ${name}’s test`, true, p)}</p>
<p style="margin:0 0 4px">${button(links.full, `See ${name}’s full progress`, false, p)}</p>
<p style="margin:18px 0 0;font-size:12px;color:${p.muted}">You get this because you approved ${escape(name)}’s linkedIt account. <a href="${escape(links.stop)}" style="color:${p.muted}">Stop these weekly emails</a></p>`,
    p,
  );
  return { to, subject, text, html };
}

function reminder(
  to: string,
  subject: string,
  lines: string[],
  buttonLabel: string,
  links: { start: string; stop: string },
  stopLabel: string,
  p: Palette,
): Email {
  const text = [...lines, `${buttonLabel}: ${links.start}`, `${stopLabel}: ${links.stop} (or turn it off in Settings)`].join('\n\n');
  const html = page(
    `${lines.map((l, i) => `<p style="margin:0 0 10px${i === 0 ? ';font-size:17px;font-weight:800' : ''}">${escape(l)}</p>`).join('\n')}
<p style="margin:16px 0 4px">${button(links.start, buttonLabel, true, p)}</p>
<p style="margin:18px 0 0;font-size:12px;color:${p.muted}"><a href="${escape(links.stop)}" style="color:${p.muted}">${escape(stopLabel)}</a>, or turn it off in Settings.</p>`,
    p,
  );
  return { to, subject, text, html };
}

/** 7:00 on a test day: what today's test is. */
export function morningEmail(to: string, name: string, noun: 'test' | 'quiz', what: string, links: { start: string; stop: string }, p: Palette): Email {
  return reminder(
    to,
    `Today’s ${noun} is ready`,
    [`Good morning, ${first(name)}.`, `Today’s ${noun}: ${what}.`],
    `Start the ${noun}`,
    links,
    'Stop morning reminders',
    p,
  );
}

/** 19:00 on a test day when today's test isn't done. */
export function eveningEmail(to: string, name: string, noun: 'test' | 'quiz', links: { start: string; stop: string }, p: Palette): Email {
  return reminder(
    to,
    `Today’s ${noun} is still waiting`,
    [`There’s still time, ${first(name)}.`, `Today’s ${noun} isn’t done yet. It counts towards your streak.`],
    `Start the ${noun}`,
    links,
    'Stop evening nudges',
    p,
  );
}
