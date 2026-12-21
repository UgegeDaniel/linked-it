import { useEffect, useRef, useState, type ReactNode } from 'react';
import { api, type Project, type ProjectMilestone, type ProjectSummary } from '../api';
import { Link, navigate } from '../router';
import { Failed, Icon, Loading, ScoreRing, Switch, TabBar } from '../ui';
import { TrackIcon } from '../art';
import { useLoad } from '../useLoad';

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

type Mark = 'done' | 'late' | 'today' | 'later';

function markFor(day: number, today: number, done: boolean): Mark {
  if (done) return 'done';
  if (day < today) return 'late';
  return day === today ? 'today' : 'later';
}

function longDate(key: string) {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** Monday to Saturday with a square per milestone (or per day, compact), then Sunday for hand-in. */
export function WeekStrip({ today, days, compact = false }: { today: number; days: { done: boolean }[][]; compact?: boolean }) {
  return (
    <div className={`week${compact ? ' compact' : ''}`} role="img" aria-label={`Milestones by day, today is ${DAY_NAMES[today] ?? 'past the week'}`}>
      {DAYS.map((name, d) => (
        <div key={name} className={`week-day${d === today ? ' now' : ''}`}>
          {name}
          {d === 6 ? (
            <div className="week-due">{compact ? 'Due' : 'Hand in'}</div>
          ) : (
            <div className="week-marks">
              {(compact ? (days[d]!.length ? [{ done: days[d]!.every((m) => m.done) }] : []) : days[d]!).map((m, i) => (
                <span key={i} className={`mark ${markFor(d, today, m.done)}`} />
              ))}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

/** The Today screen's card for this week's project. */
export function ProjectCard({ project }: { project: ProjectSummary }) {
  const days = project.days.map((d) => Array.from({ length: d.planned }, (_, i) => ({ done: i < d.done })));
  return (
    <Link to="/project" className="card project-card">
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="label muted">This week’s project</span>
        <span className="pill">{project.subjectName}</span>
      </div>
      <div className="row" style={{ gap: 12 }}>
        <TrackIcon subject={project.subjectName} size={40} />
        <div className="project-title">{project.title}</div>
      </div>
      <WeekStrip today={project.today} days={days} compact />
      <Progressline doneCount={project.doneCount} total={project.total} behind={project.behind} handedIn={project.handedIn} />
    </Link>
  );
}

function Progressline({ doneCount, total, behind, handedIn, extra }: { doneCount: number; total: number; behind: number; handedIn: boolean; extra?: ReactNode }) {
  return (
    <div className="row" style={{ gap: 8, fontSize: 13, flexWrap: 'wrap' }}>
      <b>
        {doneCount} of {total} milestones
      </b>
      {handedIn ? <span className="pill">Handed in</span> : behind > 0 && <span className="pill warn">{behind} behind plan</span>}
      {extra}
    </div>
  );
}

function MilestoneRow({ m, onToggle, locked }: { m: ProjectMilestone; onToggle: (m: ProjectMilestone) => void; locked: boolean }) {
  return (
    <div className="milestone">
      <button
        type="button"
        role="checkbox"
        aria-checked={m.done}
        aria-label={m.done ? `Mark not done: ${m.task}` : `Mark done: ${m.task}`}
        className="tick"
        disabled={locked}
        onClick={() => onToggle(m)}
      >
        {m.done && <Icon.check />}
      </button>
      <div className="stack" style={{ gap: 5 }}>
        <div className="milestone-task">{m.task}</div>
        <span className="commit">{m.commit}</span>
        {m.doneWhen && <span className="muted" style={{ fontSize: 12.5 }}>Done when: {m.doneWhen}</span>}
      </div>
    </div>
  );
}

/** 10 Project */
export function ProjectScreen() {
  const page = useLoad(() => api.project());
  // Local changes (ticks) layered over what was loaded; cleared when the page loads again.
  const [override, setOverride] = useState<Project | null>(null);
  const [error, setError] = useState(false);
  const latest = useRef(0);
  useEffect(() => setOverride(null), [page]);

  if (page.status === 'loading') return <Loading />;
  if (page.status === 'error') return <Failed onRetry={page.reload} />;
  const { past } = page.data;
  const project = override ?? page.data.project;

  if (!project) {
    return (
      <div className="screen">
        <div className="body">
          <h1 className="h1">This week’s project</h1>
          <p className="muted">There’s no project for your subjects yet. New ones are added to the Projects list every week.</p>
          <PastWeeks past={past} />
        </div>
        <TabBar current="/project" />
      </div>
    );
  }

  const p = project;
  const locked = !p.canHandIn;
  const toggle = (m: ProjectMilestone) => {
    // Show the tick at once. Only the reply to the latest tick is used, since it holds every tick before it.
    setOverride({ ...p, milestones: p.milestones.map((x) => (x.index === m.index ? { ...x, done: !m.done } : x)), doneCount: p.doneCount + (m.done ? -1 : 1) });
    setError(false);
    const n = ++latest.current;
    api.setMilestone(p.id, m.index, !m.done).then(
      (saved) => {
        if (n === latest.current) setOverride(saved);
      },
      () => {
        if (n !== latest.current) return;
        setError(true);
        page.reload();
      },
    );
  };

  const late = p.milestones.filter((m) => !m.done && m.day < p.today);
  const todays = p.milestones.filter((m) => m.day === p.today);
  const coming = p.milestones.filter((m) => m.day > p.today && m.day < 6);
  const doneBefore = p.milestones.filter((m) => m.done && m.day < p.today);
  const days = Array.from({ length: 6 }, (_, d) => p.milestones.filter((m) => m.day === d));
  const lateFrom = late.length ? DAY_NAMES[Math.min(...late.map((m) => m.day))] : null;

  return (
    <div className="screen">
      <div className="body" style={{ gap: 12 }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="pill">{p.subjectName}</span>
          <span className="muted" style={{ fontSize: 12.5, fontWeight: 600 }}>
            {longDate(p.weekStart).replace(/ \w+$/, '')} to {longDate(p.weekEnd)}
          </span>
        </div>
        <h1 className="h1" style={{ fontSize: 24, lineHeight: 1.2 }}>
          {p.title}
        </h1>
        <WeekStrip today={p.today} days={days} />
        <Progressline
          doneCount={p.doneCount}
          total={p.total}
          behind={p.behind}
          handedIn={!!p.handedInAt}
          extra={
            p.link && (
              <a href={p.link} target="_blank" rel="noreferrer" className="repo">
                <Icon.branch />
                {p.link.replace(/^https?:\/\/(www\.)?(github\.com\/[^/]+\/)?/, '').replace(/\/$/, '')}
              </a>
            )
          }
        />
        {error && (
          <p className="error" role="alert">
            That tick didn’t save. Here is the project as it is now.
          </p>
        )}

        {p.handedInAt ? (
          <div className="card" style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <ScoreRing percent={Math.round((p.score / Math.max(p.maxScore, 1)) * 100)} size={72} />
            <div className="stack" style={{ gap: 4 }}>
              <b>
                Handed in: {p.score}, {p.grade}
              </b>
              <Link to={`/project/${p.id}/share`}>Share what you built</Link>
            </div>
          </div>
        ) : (
          <>
            {late.length > 0 && (
              <>
                <h2 className="section late">Catch up from {lateFrom}</h2>
                {late.map((m) => (
                  <MilestoneRow key={m.index} m={m} onToggle={toggle} locked={locked} />
                ))}
              </>
            )}
            {p.today < 6 ? (
              <>
                <h2 className="section">Today, {DAY_NAMES[p.today]}</h2>
                {todays.length ? (
                  todays.map((m) => <MilestoneRow key={m.index} m={m} onToggle={toggle} locked={locked} />)
                ) : (
                  <p className="muted" style={{ margin: 0, fontSize: 13.5 }}>
                    Nothing planned for today. Catch up or get ahead.
                  </p>
                )}
              </>
            ) : (
              <h2 className="section">Today, Sunday: hand-in day</h2>
            )}
            {coming.length > 0 && (
              <details className="more">
                <summary>Coming up this week ({coming.length})</summary>
                {coming.map((m) => (
                  <MilestoneRow key={m.index} m={m} onToggle={toggle} locked={locked} />
                ))}
              </details>
            )}
            {doneBefore.length > 0 && (
              <details className="more">
                <summary>
                  <Icon.check /> {doneBefore.length} done earlier this week
                </summary>
                {doneBefore.map((m) => (
                  <MilestoneRow key={m.index} m={m} onToggle={toggle} locked={locked} />
                ))}
              </details>
            )}
            <p className="muted" style={{ margin: 0, fontSize: 12.5 }}>
              Tick milestones as you finish them. Ticking them from your GitHub commits is coming soon.
            </p>
          </>
        )}

        {p.brief && (
          <details className="more">
            <summary>About this project</summary>
            <p style={{ whiteSpace: 'pre-line', margin: '8px 0 0', fontSize: 14, lineHeight: 1.5 }}>{p.brief}</p>
          </details>
        )}
        <PastWeeks past={past} />
      </div>
      {p.canHandIn && (
        <div style={{ padding: '8px 20px 10px' }}>
          <Link to="/project/hand-in" className="btn btn-primary">
            Go to hand-in
          </Link>
        </div>
      )}
      <TabBar current="/project" />
    </div>
  );
}

function PastWeeks({ past }: { past: { id: string; title: string; weekStart: string; handedIn: boolean; score: number; grade: string }[] }) {
  if (!past.length) return null;
  return (
    <details className="more">
      <summary>Past weeks ({past.length})</summary>
      {past.map((w) => (
        <div key={w.id} className="row" style={{ justifyContent: 'space-between', fontSize: 13.5, padding: '8px 0', borderTop: '1px solid var(--border)' }}>
          <span>
            <b>{w.title}</b>
            <br />
            <span className="muted">Week of {longDate(w.weekStart)}</span>
          </span>
          <b>{w.handedIn ? `${w.score}, ${w.grade}` : 'Not handed in'}</b>
        </div>
      ))}
    </details>
  );
}

/** 11 Hand-in */
export function HandIn() {
  const page = useLoad(() => api.project());
  const [link, setLink] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Nothing to hand in (handed in already, or no project): back to the project.
  const closed = page.status === 'ready' && !page.data.project?.canHandIn;
  useEffect(() => {
    if (closed) navigate('/project', { replace: true });
  }, [closed]);

  if (page.status === 'loading') return <Loading />;
  if (page.status === 'error') return <Failed onRetry={page.reload} />;
  const p = page.data.project;
  if (!p || !p.canHandIn) return null;

  const milestonesItem = p.rubric.find((r) => r.auto);
  const milestonePoints = milestonesItem ? Math.round((milestonesItem.points * p.doneCount) / Math.max(p.total, 1)) : 0;
  const score = milestonePoints + p.rubric.filter((r) => !r.auto && ticked.has(r.name)).reduce((n, r) => n + r.points, 0);
  const percent = Math.round((score * 100) / Math.max(p.maxScore, 1));
  const grade = percent >= 90 ? 'Distinction' : percent >= 75 ? 'Merit' : percent >= 60 ? 'Pass' : 'Not yet';
  const validLink = /^https?:\/\/\S+\.\S+/i.test(link.trim());

  const submit = async () => {
    setSending(true);
    setError(null);
    try {
      await api.handIn(p.id, link.trim(), [...ticked]);
      navigate(`/project/${p.id}/share`, { replace: true });
    } catch {
      setError('That didn’t send. Check the link and try again.');
      setSending(false);
    }
  };

  return (
    <div className="screen">
      <div className="row" style={{ padding: '22px 20px 6px' }}>
        <Link to="/project" className="icon-btn" aria-label="Back to the project">
          <Icon.back />
        </Link>
        <span className="label muted" style={{ fontSize: 14 }}>
          {p.title}
        </span>
      </div>
      <div className="body" style={{ paddingTop: 10 }}>
        <h1 className="h1" style={{ fontSize: 26 }}>
          Hand in your project
        </h1>
        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="plink" className="label" style={{ fontSize: 13.5 }}>
            Link to your work
          </label>
          <input
            id="plink"
            className="input"
            style={{ fontSize: 14, fontWeight: 600 }}
            type="url"
            inputMode="url"
            placeholder="https://github.com/you/your-project"
            value={link}
            onChange={(e) => setLink(e.target.value)}
          />
          <span className="muted" style={{ fontSize: 12.5 }}>
            Your repository, or a live link to it working.
          </span>
        </div>
        <div className="card" style={{ borderRadius: 18, padding: 16 }}>
          <div className="row" style={{ gap: 14 }}>
            <ScoreRing percent={percent} size={72} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>
                Self-score: {score}, {grade}
              </div>
              <div className="muted" style={{ fontSize: 12.5, lineHeight: 1.45 }}>
                90 Distinction, 75 Merit, 60 Pass
              </div>
            </div>
          </div>
          {milestonesItem && (
            <div className="rubric">
              <span className="box auto" />
              <span style={{ flex: 1, fontSize: 13.5 }}>
                <b>{milestonesItem.name}</b>
                <br />
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {p.doneCount} of {p.total}, counted from your ticks
                </span>
              </span>
              <b>
                {milestonePoints}/{milestonesItem.points}
              </b>
            </div>
          )}
          {p.rubric
            .filter((r) => !r.auto)
            .map((r) => {
              const on = ticked.has(r.name);
              return (
                <button
                  key={r.name}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  className="rubric"
                  onClick={() =>
                    setTicked((t) => {
                      const next = new Set(t);
                      if (on) next.delete(r.name);
                      else next.add(r.name);
                      return next;
                    })
                  }
                >
                  <span className={`box${on ? ' on' : ''}`}>{on && <Icon.check />}</span>
                  <span style={{ flex: 1, fontSize: 13.5 }}>
                    <b>{r.name}</b>
                    <br />
                    <span className="muted" style={{ fontSize: 12.5 }}>
                      {r.description}
                    </span>
                  </span>
                  <b>{r.points}</b>
                </button>
              );
            })}
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </div>
      <div className="footer">
        <button type="button" className="btn btn-accent" disabled={!validLink || sending} onClick={() => void submit()}>
          {sending ? 'Handing in…' : 'Submit project'}
        </button>
      </div>
    </div>
  );
}

/** 12 Share */
export function Share({ id }: { id: string }) {
  const data = useLoad(() => api.projectPost(id), [id]);
  // The learner's edits; until they type, the draft as loaded.
  const [edited, setPost] = useState<string | null>(null);
  const [preview, setPreview] = useState(true);
  // Only a handed-in project has anything to share.
  const notHandedIn = data.status === 'ready' && !data.data.project.handedInAt;
  useEffect(() => {
    if (notHandedIn) navigate('/project', { replace: true });
  }, [notHandedIn]);

  if (data.status === 'error') return <Failed onRetry={data.reload} />;
  if (data.status === 'loading' || notHandedIn) return <Loading />;
  const { project } = data.data;
  const post = edited ?? data.data.post;
  const link = project.link?.replace(/^https?:\/\//, '') ?? '';
  // Without the preview, take the link out so LinkedIn doesn't turn it into a card.
  const text = preview || !link ? post : post.replace(new RegExp(`\\n*Code: ${link.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\n|$)`), '');

  const publish = () => {
    window.open(`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    navigate('/today');
  };

  return (
    <div className="screen">
      <div className="body" style={{ paddingTop: 28 }}>
        <div className="row" style={{ background: 'var(--tint)', borderRadius: 16, padding: '12px 14px' }}>
          <span className="done-badge">
            <Icon.check />
          </span>
          <div style={{ fontSize: 14, lineHeight: 1.4 }}>
            <b>Project handed in.</b> Score {project.score}, {project.grade}. It’s saved to your past weeks.
          </div>
        </div>
        <h1 className="h1" style={{ fontSize: 26, marginTop: 6 }}>
          Share what you built?
        </h1>
        <p className="muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          We drafted a LinkedIn post for you. Edit it freely; nothing is posted until you press Post on LinkedIn.
        </p>
        <div className="stack" style={{ gap: 6 }}>
          <label htmlFor="post" className="label" style={{ fontSize: 13.5 }}>
            Your post
          </label>
          <textarea id="post" className="post" rows={12} value={post} onChange={(e) => setPost(e.target.value)} />
        </div>
        {link && (
          <div className="card tight" style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <div style={{ flex: 1, fontSize: 13.5 }}>
              <b>Add a link preview</b>
              <br />
              <span className="muted" style={{ fontSize: 12.5 }}>
                Shows your repository as a card
              </span>
            </div>
            <Switch checked={preview} onChange={setPreview} label="Add a link preview" />
          </div>
        )}
      </div>
      <div className="footer">
        <button type="button" className="btn btn-accent" onClick={publish}>
          Publish to LinkedIn
        </button>
        <Link to="/today" className="btn" style={{ minHeight: 44, color: 'var(--primary)' }}>
          Not now
        </Link>
      </div>
    </div>
  );
}
