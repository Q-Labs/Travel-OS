import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TRIPS } from '../../lib/data';
import { MetricsStrip } from './MetricsStrip';

// #137: nobody set an annual budget, so the year's spend is shown alone.
describe('MetricsStrip', () => {
  it("shows the year's spend with no annual target", () => {
    render(<MetricsStrip trips={TRIPS} />);
    expect(screen.getByText(/^\d{4} spend$/)).toBeInTheDocument();
    expect(screen.queryByText(/spend of/i)).toBeNull();
    expect(screen.queryByText(/of annual/i)).toBeNull();
  });
});
