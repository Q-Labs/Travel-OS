import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { ErrorState } from './ErrorState';

describe('ErrorState', () => {
  it('says what went wrong, as an alert a screen reader announces at once', () => {
    render(<ErrorState title="Could not load your trips" body="No connection." />);
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your trips');
    expect(screen.getByRole('alert')).toHaveTextContent('No connection.');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('offers its action, and runs it when pressed', async () => {
    const onClick = vi.fn();
    render(<ErrorState title="Not saved" body="No connection." action={{ label: 'Try again', onClick }} />);
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});
