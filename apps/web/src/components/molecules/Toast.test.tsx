import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Toast } from './Toast';

describe('Toast', () => {
  it('says its message as a polite status', () => {
    render(<Toast message="Saved." />);
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });
});
