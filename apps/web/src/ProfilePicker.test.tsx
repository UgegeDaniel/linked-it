import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { fitProfile, ProfilePicker, type ProfileValue } from './ProfilePicker';

afterEach(cleanup);

function Harness({ initial }: { initial: ProfileValue }) {
  const [v, setV] = useState(initial);
  return (
    <>
      <ProfilePicker value={v} onChange={(next) => setV(fitProfile(next))} />
      <output data-testid="value">{JSON.stringify(v)}</output>
    </>
  );
}
const value = () => JSON.parse(screen.getByTestId('value').textContent!) as ProfileValue;

describe('ProfilePicker, for a student who signed up before classes', () => {
  const gcse: ProfileValue = { country: 'United Kingdom', region: null, classId: '', examIds: ['gcse'] };

  it('shows the exams they hold before a class is chosen', () => {
    render(<Harness initial={gcse} />);
    expect(screen.getByText(/Currently preparing for GCSE/)).toBeTruthy();
  });

  it('keeps an exam no longer offered, ticked, until they untick it', () => {
    render(<Harness initial={gcse} />);
    fireEvent.change(screen.getByLabelText('Nation'), { target: { value: 'England' } });
    fireEvent.click(screen.getByRole('radio', { name: 'Year 11' }));
    expect(value().examIds).toEqual(['gcse']);
    expect(screen.getByText(/No longer offered for your class: GCSE\. Untick it/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /^GCSE/ }));
    expect(value().examIds).toEqual([]);
  });

  it('keeps an exam a younger class drops, so the student sees it go', () => {
    render(<Harness initial={{ country: 'Nigeria', region: null, classId: 'ss3', examIds: ['waec', 'jamb'] }} />);
    fireEvent.click(screen.getByRole('radio', { name: 'SS1' }));
    expect(value().examIds).toEqual(['waec', 'jamb']);
    expect(screen.getByText(/No longer offered for your class: JAMB/)).toBeTruthy();
  });

  it('clears the class when the region is cleared', () => {
    render(<Harness initial={{ country: 'United Kingdom', region: 'England', classId: 'year-11', examIds: ['gcse-aqa'] }} />);
    fireEvent.change(screen.getByLabelText('Nation'), { target: { value: '' } });
    expect(value().classId).toBe('');
  });
});
