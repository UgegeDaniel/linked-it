import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PassMarksData, SubjectResultsData } from './api';
import { ResultsAndPassMarks } from './SubjectResults';

const results = (passMark: number, rating: 'strong' | 'at-risk'): SubjectResultsData => ({
  passMark,
  overall: { percent: 70, answered: 10, rating, testsPassed: 1, testsTaken: 1 },
  subjects: [{ id: 'mathematics', name: 'Mathematics', passMark, percent: 70, answered: 10, rating, topics: [] }],
});
const marks = (all: number | null): PassMarksData => ({ default: 50, all, subjects: [] });

afterEach(cleanup);

describe('results and pass marks together', () => {
  it('shows the new marks in the results after a save, without reloading the editor', async () => {
    const loadResults = vi.fn().mockResolvedValueOnce(results(50, 'strong')).mockResolvedValue(results(80, 'at-risk'));
    const loadMarks = vi.fn().mockResolvedValue(marks(null));
    const saveMarks = vi.fn().mockResolvedValue(marks(80));
    render(<ResultsAndPassMarks who="Tobi" loadResults={loadResults} loadMarks={loadMarks} saveMarks={saveMarks} />);

    expect(await screen.findAllByText('Strong', {}, { timeout: 4000 })).not.toHaveLength(0);
    fireEvent.click(await screen.findByRole('button', { name: 'Set' }, { timeout: 4000 }));
    fireEvent.click(screen.getByRole('button', { name: 'Save pass marks' }));

    await screen.findByText(/Saved/);
    expect(screen.queryByText('Loading pass marks')).toBeNull();
    expect(loadMarks).toHaveBeenCalledTimes(1);
    expect(saveMarks).toHaveBeenCalledWith({ all: 50 });
    await waitFor(() => expect(screen.getAllByText('At risk')).not.toHaveLength(0), { timeout: 4000 });
    expect(loadResults).toHaveBeenCalledTimes(2);
  }, 15000);
});
