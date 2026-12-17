import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Banner } from './Banner';

describe('Banner', () => {
  it('is an alert for an error, so it is read out at once, with a button that runs the action', async () => {
    const onClick = vi.fn();
    render(<Banner tone="error" action={{ label: 'Try again', onClick }}>Not saved.</Banner>);
    expect(screen.getByRole('alert')).toHaveTextContent('Not saved.');
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('is a polite status for a notice, with no button when there is no action', () => {
    render(<Banner tone="notice">Saved.</Banner>);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
