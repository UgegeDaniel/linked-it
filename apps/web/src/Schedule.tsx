import { WEEKDAYS, testWeekdays, type EmailSchedule, type Weekday } from '@linkedit/core';
import { useState } from 'react';
import { countTestDays, DAY_LETTER, DAY_LONG, daysText, hourLabel, toggleDay } from './schedule-text';

// Choosing test days and email times: used in Settings, on the tutor's student page, the parent's page and the admin's.

const HOURS = Array.from({ length: 24 }, (_, h) => h);

function DayChips({ label, days, onToggle }: { label: string; days: readonly Weekday[]; onToggle: (d: Weekday) => void }) {
  return (
    <div className="day-chips" role="group" aria-label={label}>
      {WEEKDAYS.map((d) => (
        <button key={d} type="button" className="chip day-chip" aria-pressed={days.includes(d)} aria-label={DAY_LONG[d]} onClick={() => onToggle(d)}>
          {DAY_LETTER[d]}
        </button>
      ))}
    </div>
  );
}

/**
 * Every day, school days, or chosen days. Reports every choice, too few days included: the page checks
 * `countTestDays(value) >= min` before saving, and the server checks again.
 */
export function TestDaysPicker({ value, min, onChange, id = 'test-days' }: { value: string; min: number; onChange: (v: string) => void; id?: string }) {
  const preset = value === 'every' || value === 'school' ? value : 'choose';
  const [choosing, setChoosing] = useState(preset === 'choose');
  const mode = choosing ? 'choose' : preset;
  const days = value ? testWeekdays(value) : [];
  const options: [typeof mode, string, boolean][] = [
    ['every', 'Every day', false],
    ['school', 'School days', min > 5],
    ['choose', 'Choose days', false],
  ];
  return (
    <div className="col-gap">
      <div className="chips" role="radiogroup" aria-labelledby={`${id}-label`}>
        {options.map(([k, label, off]) => (
          <button
            key={k}
            type="button"
            role="radio"
            className="chip"
            aria-checked={mode === k}
            aria-disabled={off}
            onClick={() => {
              if (off) return;
              setChoosing(k === 'choose');
              if (k !== 'choose') onChange(k);
              else if (preset !== 'choose') onChange(testWeekdays(value).join(','));
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === 'choose' && <DayChips label="Test days" days={days} onToggle={(d) => onChange(toggleDay(days, d).join(','))} />}
      <p className="small muted" style={{ margin: 0 }} role="status">
        {countTestDays(value) < min
          ? `Choose at least ${min} test days a week.`
          : `${countTestDays(value)} test days a week, ${7 - countTestDays(value)} rest days. At least ${min} test days.`}
      </p>
    </div>
  );
}

const ROWS = [
  ['morning', 'Morning reminder', 'When the test is ready'],
  ['evening', 'Evening nudge', 'Only if the test isn’t done'],
] as const;

/** Each email's days and hour. The report row shows only when a parent gets it. */
export function EmailTimesEditor({ value, onChange, showReport }: { value: EmailSchedule; onChange: (v: EmailSchedule) => void; showReport: boolean }) {
  const [note, setNote] = useState<string | null>(null);
  function hourSelect(label: string, hour: number, set: (h: number) => void) {
    return (
      <select className="input hour-select" aria-label={label} value={hour} onChange={(e) => set(Number(e.target.value))}>
        {HOURS.map((h) => (
          <option key={h} value={h}>
            {hourLabel(h)}
          </option>
        ))}
      </select>
    );
  }
  return (
    <div className="list">
      {ROWS.map(([key, title, hint]) => (
        <div key={key} className="list-row schedule-row">
          <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div className="title">{title}</div>
              <div className="small muted">{hint}</div>
            </div>
            {hourSelect(`${title} time`, value[key].hour, (h) => onChange({ ...value, [key]: { ...value[key], hour: h } }))}
          </div>
          <DayChips
            label={`${title} days`}
            days={value[key].days}
            onToggle={(d) => {
              const days = toggleDay(value[key].days, d);
              if (!days.length) return setNote('Keep at least one day. To stop an email, turn it off instead.');
              setNote(null);
              onChange({ ...value, [key]: { ...value[key], days } });
            }}
          />
        </div>
      ))}
      {showReport && (
        <div className="list-row schedule-row">
          <div className="row" style={{ justifyContent: 'space-between', gap: 10 }}>
            <div>
              <div className="title">Weekly report</div>
              <div className="small muted">To the parent, about the 7 days before</div>
            </div>
            {hourSelect('Weekly report time', value.report.hour, (h) => onChange({ ...value, report: { ...value.report, hour: h } }))}
          </div>
          <div className="day-chips" role="radiogroup" aria-label="Weekly report day">
            {WEEKDAYS.map((d) => (
              <button
                key={d}
                type="button"
                role="radio"
                className="chip day-chip"
                aria-checked={value.report.day === d}
                aria-label={DAY_LONG[d]}
                onClick={() => onChange({ ...value, report: { ...value.report, day: d } })}
              >
                {DAY_LETTER[d]}
              </button>
            ))}
          </div>
        </div>
      )}
      {note && (
        <p className="small muted" role="status" style={{ margin: 0, padding: '0 16px 10px' }}>
          {note}
        </p>
      )}
    </div>
  );
}

/** The same schedule in words, for someone who can't change it. */
export function EmailTimesSummary({ value, showReport }: { value: EmailSchedule; showReport: boolean }) {
  return (
    <div className="list">
      {ROWS.map(([key, title]) => (
        <div key={key} className="list-row">
          <span className="title" style={{ flex: 1 }}>
            {title}
          </span>
          <span className="small muted">
            {hourLabel(value[key].hour)}, {daysText(value[key].days)}
          </span>
        </div>
      ))}
      {showReport && (
        <div className="list-row">
          <span className="title" style={{ flex: 1 }}>
            Weekly report
          </span>
          <span className="small muted">
            {DAY_LONG[value.report.day]}s, {hourLabel(value.report.hour)}
          </span>
        </div>
      )}
    </div>
  );
}
