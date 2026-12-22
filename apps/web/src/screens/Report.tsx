import { useState, type ReactNode } from 'react';
import { api, ApiError, type ReportDay, type ReportWeek, type WeeklyReport } from '../api';
import { Brand, Failed, Loading } from '../ui';
import { useLoad } from '../useLoad';

// The pages behind the links in the scheduled emails: the parent's full report (P2), and stopping an email.

const shortDate = (key: string) => new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const and = (list: string[]) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);

function LinkFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="screen">
      <div className="body roomy" style={{ gap: 12 }}>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <Brand />
          <span className="small muted">No sign-in needed</span>
        </div>
        <h1 className="h1" style={{ marginTop: 8, fontSize: 27 }}>
          {title}
        </h1>
        {children}
      </div>
    </div>
  );
}

/** A link that has expired (410) or never worked (404); anything else is a failure to retry. */
function BrokenLink({ error, retry, expiredText }: { error: unknown; retry: () => void; expiredText: string }) {
  const expired = error instanceof ApiError && error.status === 410;
  const gone = error instanceof ApiError && error.status === 404;
  if (!expired && !gone) return <Failed onRetry={retry} />;
  return (
    <LinkFrame title={expired ? 'This link has expired' : 'This link no longer works'}>
      <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
        {expired ? expiredText : 'Use the link in your latest email from linkedIt.'}
      </p>
    </LinkFrame>
  );
}

function DayStrip({ days }: { days: ReportDay[] }) {
  return (
    <div className="week report-week">
      {days.map((d) => (
        <div key={d.date} className={`week-day report-day ${d.state}`}>
          <div>{d.letter}</div>
          <div className="report-score">{d.state === 'done' ? d.score : d.state === 'missed' ? 'Missed' : '–'}</div>
        </div>
      ))}
    </div>
  );
}

const changeText = (c: number | null) => (c === null ? '' : c > 0 ? `up ${c}` : c < 0 ? `down ${-c}` : 'same');

function Summary({ r }: { r: WeeklyReport }) {
  const parts = [`${r.firstName} took ${r.done} of ${plural(r.of, 'daily test')} this week.`];
  if (r.firstScore && r.lastScore && r.firstScore.day !== r.lastScore.day) {
    const way = r.lastScore.score > r.firstScore.score ? 'went up' : r.lastScore.score < r.firstScore.score ? 'went down' : 'stayed';
    parts.push(`Scores ${way} from ${r.firstScore.score}% on ${r.firstScore.day} to ${r.lastScore.score}% on ${r.lastScore.day}.`);
  }
  if (r.overdue.length) parts.push(`${plural(r.overdue.length, 'test')} ${r.overdue.length === 1 ? 'is' : 'are'} overdue (${and(r.overdue)}).`);
  return <p style={{ margin: 0, lineHeight: 1.55 }}>{parts.join(' ')}</p>;
}

export function ReportPage({ token }: { token: string }) {
  const data = useLoad(() => api.report(token), [token]);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error')
    return <BrokenLink error={data.error} retry={data.reload} expiredText="Report links last 8 days. Use the link in your latest weekly report email." />;
  const { report: r, history } = data.data;
  if (!r)
    return (
      <LinkFrame title="No tests yet">
        <p className="muted" style={{ margin: 0 }}>
          There’s nothing to report for this week yet.
        </p>
      </LinkFrame>
    );
  return (
    <LinkFrame title={`${r.firstName}’s week`}>
      <p className="small muted" style={{ margin: 0 }}>
        {shortDate(r.from)} to {shortDate(r.to)}
        {r.average !== null && ` · ${r.average}% average`}
        {r.lastWeekAverage !== null && ` (week before: ${r.lastWeekAverage}%)`}
      </p>
      <div className="card">
        <Summary r={r} />
        <DayStrip days={r.days} />
      </div>
      {r.subjects.length > 0 && (
        <div className="card">
          <h2 className="label">Subjects</h2>
          {r.subjects.map((s) => (
            <div key={s.name} className="bar-row report-subject">
              <span>{s.name}</span>
              <span>{s.percent === null ? '–' : `${s.percent}%`}</span>
              <span className="small muted">{changeText(s.change)}</span>
            </div>
          ))}
        </div>
      )}
      {r.practise && (
        <div className="note-box tint">
          To practise next: <b>{r.practise.topic}</b> in {r.practise.subject}.
        </div>
      )}
      {r.tutorUpdates.length > 0 && (
        <div className="card">
          <h2 className="label">Tutor updates</h2>
          {r.tutorUpdates.map((u) => (
            <p key={u} style={{ margin: 0, lineHeight: 1.5 }}>
              {u}
            </p>
          ))}
        </div>
      )}
      <History weeks={history} />
    </LinkFrame>
  );
}

function History({ weeks }: { weeks: ReportWeek[] }) {
  return (
    <div className="card">
      <h2 className="label">Last four weeks</h2>
      {weeks.map((w) => (
        <div key={w.from} className="report-history">
          <span>Week of {shortDate(w.from)}</span>
          <span className="muted">
            {w.of === 0 ? 'No test days' : `${w.done} of ${w.of} tests`}
            {w.average !== null && ` · ${w.average}%`}
          </span>
        </div>
      ))}
    </div>
  );
}

const STOP_TEXT = {
  report: (name: string) => `You’ll stop getting ${name}’s weekly report by email.`,
  morning: () => 'You’ll stop getting the morning email when your daily test is ready.',
  evening: () => 'You’ll stop getting the evening email when your daily test is still waiting.',
};

export function StopEmails({ token }: { token: string }) {
  const data = useLoad(() => api.stopInfo(token), [token]);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (data.status === 'loading') return <Loading />;
  if (data.status === 'error') return <BrokenLink error={data.error} retry={data.reload} expiredText="" />;
  const info = data.data;

  async function stop() {
    setBusy(true);
    setFailed(false);
    try {
      await api.stop(token);
      setDone(true);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (done || info.stopped)
    return (
      <LinkFrame title="Done">
        <p className="muted" style={{ margin: 0, lineHeight: 1.55 }}>
          You won’t get these emails any more.
          {info.kind !== 'report' && ' You can turn them back on in Settings.'}
        </p>
      </LinkFrame>
    );
  return (
    <LinkFrame title="Stop these emails?">
      <p style={{ margin: 0, lineHeight: 1.55 }}>{STOP_TEXT[info.kind](info.firstName)}</p>
      {failed && (
        <p className="small" style={{ margin: 0, color: 'var(--warn-ink)' }}>
          That didn’t work. Try again.
        </p>
      )}
      <button type="button" className="btn btn-primary push" disabled={busy} onClick={() => void stop()}>
        Stop these emails
      </button>
    </LinkFrame>
  );
}
