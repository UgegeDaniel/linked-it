import type { Student } from '@linkedit/store';
import { describe, expect, it } from 'vitest';
import { readReportLink, readStopToken, reportLinkToken, stopToken } from './email-links.js';
import { parentLinkToken } from './parent-link.js';

const SECRET = 's'.repeat(32);
const SENT = new Date('2026-12-19T08:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const student = { userId: 'stu', parentEmail: 'ngozi@example.test' } as Student;
const studentOf = (id: string) => (id === 'stu' ? student : undefined);

describe('report links', () => {
  it('opens the report for the student it names, for 8 days', () => {
    const token = reportLinkToken(SECRET, 'stu', 'Ngozi@Example.test', SENT);
    expect(readReportLink(SECRET, token, new Date(SENT.getTime() + 7 * DAY), studentOf)).toEqual({ student });
    expect(readReportLink(SECRET, token, new Date(SENT.getTime() + 9 * DAY), studentOf)).toBe('expired');
  });

  it('stops working when the parent email changes or the link is altered', () => {
    const token = reportLinkToken(SECRET, 'stu', 'someone@example.test', SENT);
    expect(readReportLink(SECRET, token, SENT, studentOf)).toBe('invalid');
    const good = reportLinkToken(SECRET, 'stu', 'ngozi@example.test', SENT);
    expect(readReportLink(SECRET, `${good}x`, SENT, studentOf)).toBe('invalid');
    expect(readReportLink(SECRET, 'nonsense', SENT, studentOf)).toBe('invalid');
  });

  it("doesn't accept a parent's change link as a report link", () => {
    expect(readReportLink(SECRET, parentLinkToken(SECRET, 'stu', 'ngozi@example.test', SENT), SENT, studentOf)).toBe('invalid');
  });
});

describe('stop links', () => {
  it('names what to stop and for whom, and never expires', () => {
    expect(readStopToken(SECRET, stopToken(SECRET, 'morning', 'u1'))).toEqual({ kind: 'morning', userId: 'u1', emailKey: null });
    expect(readStopToken(SECRET, stopToken(SECRET, 'evening', 'u1'))).toMatchObject({ kind: 'evening' });
    const report = readStopToken(SECRET, stopToken(SECRET, 'report', 'stu', 'ngozi@example.test'));
    expect(report).toMatchObject({ kind: 'report', userId: 'stu' });
    expect(report!.emailKey).toEqual(expect.any(String));
  });

  it('refuses an altered link', () => {
    const token = stopToken(SECRET, 'morning', 'u1');
    expect(readStopToken(SECRET, `${token}x`)).toBeNull();
    expect(readStopToken('t'.repeat(32), token)).toBeNull();
    expect(readStopToken(SECRET, 'nonsense')).toBeNull();
  });
});
