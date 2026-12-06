import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';

const state: { inboxToken: string | null; setShowIntegrations: ReturnType<typeof vi.fn> } = {
  inboxToken: null,
  setShowIntegrations: vi.fn(),
};

vi.mock('../../app/AppContext', () => ({
  useApp: () => state,
}));

import { IntegrationsModal } from './IntegrationsModal';

const writeText = vi.fn().mockResolvedValue(undefined);

beforeEach(() => {
  state.inboxToken = null;
  state.setShowIntegrations = vi.fn();
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText },
    configurable: true,
  });
});

afterEach(() => {
  vi.clearAllMocks();
});

function calendarButton() {
  // The calendar row's action button sits next to its name.
  const row = screen.getByText('Calendar export').closest('.integ-row') as HTMLElement;
  return row.querySelector('button') as HTMLButtonElement;
}

describe('IntegrationsModal calendar feed', () => {
  it('marks calendar export connected once the user has a token', () => {
    state.inboxToken = 'a1b2c3';
    render(<IntegrationsModal />);
    expect(calendarButton()).toHaveTextContent('Manage');
  });

  it('reveals the feed URL and copies it', async () => {
    state.inboxToken = 'a1b2c3';
    render(<IntegrationsModal />);
    fireEvent.click(calendarButton());

    const url = `${window.location.origin}/api/calendar/a1b2c3`;
    expect(screen.getByText(url)).toBeInTheDocument();

    const copy = screen.getByRole('button', { name: 'Copy' });
    fireEvent.click(copy);
    expect(writeText).toHaveBeenCalledWith(url);
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('goes back to Copy after a moment so a second copy still gives feedback', async () => {
    state.inboxToken = 'a1b2c3';
    const timeout = vi.spyOn(window, 'setTimeout');
    render(<IntegrationsModal />);
    fireEvent.click(calendarButton());
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();

    const reset = timeout.mock.calls.find(([, ms]) => ms === 2000)?.[0];
    expect(reset).toBeTypeOf('function');
    act(() => (reset as () => void)());
    expect(screen.getByRole('button', { name: 'Copy' })).toBeInTheDocument();
    timeout.mockRestore();
  });

  it('hides the feed again when toggled off', () => {
    state.inboxToken = 'a1b2c3';
    render(<IntegrationsModal />);
    const url = `${window.location.origin}/api/calendar/a1b2c3`;
    fireEvent.click(calendarButton());
    expect(screen.getByText(url)).toBeInTheDocument();
    fireEvent.click(calendarButton());
    expect(screen.queryByText(url)).not.toBeInTheDocument();
  });

  it('does not claim a connection before the user has a token', () => {
    render(<IntegrationsModal />);
    const row = screen.getByText('Calendar export').closest('.integ-row') as HTMLElement;

    // Without a token there is no feed to hand out, so the row must not say Connected.
    expect(row).toHaveTextContent('Available');
    expect(row).not.toHaveTextContent('Connected');
    expect(calendarButton()).toHaveTextContent('Connect');

    fireEvent.click(calendarButton());
    expect(screen.queryByRole('button', { name: 'Copy' })).not.toBeInTheDocument();
  });

  it('does not render actionable buttons for rows that cannot be actioned', () => {
    state.inboxToken = 'a1b2c3';
    render(<IntegrationsModal />);
    const rows = Array.from(document.querySelectorAll('.integ-row')) as HTMLElement[];

    for (const row of rows) {
      const name = (row.querySelector('strong') as HTMLElement).textContent;
      const btn = row.querySelector('button') as HTMLButtonElement;
      // Calendar is the only row with an implemented action.
      expect(btn.disabled).toBe(name !== 'Calendar export');
    }
  });

  it('closes from the Done button', () => {
    render(<IntegrationsModal />);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(state.setShowIntegrations).toHaveBeenCalledWith(false);
  });
});

// #137: the list shows only what works, or says plainly to forward the email.
describe('IntegrationsModal rows', () => {
  it('lists the inbox, the calendar feed and the two forward-the-email notes, and nothing unbuilt', () => {
    render(<IntegrationsModal />);
    const names = Array.from(document.querySelectorAll('.integ-row strong')).map((n) => n.textContent);
    expect(names).toEqual(['Forwarding inbox', 'Calendar export', 'Airbnb', 'OpenTable']);
    expect(screen.queryByText(/not built|not wired/i)).toBeNull();
    for (const gone of ['Gmail', 'Flight tracking', 'Browser extension', 'Viator / GetYourGuide']) {
      expect(screen.queryByText(gone)).toBeNull();
    }
  });
});

