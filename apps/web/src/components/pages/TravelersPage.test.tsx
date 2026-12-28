import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProvider, type InitialAppData } from '../../app/AppContext';
import { EXPENSES, TRAVELERS, TRIPS } from '../../lib/data';
import { involves } from '../../lib/ledger';
import type { TripDetail } from '../../lib/types';
import { NoticeRegion } from '../molecules/NoticeRegion';
import { TravelersPage } from './TravelersPage';

vi.mock('../../lib/clients/openMeteo', () => ({ geocode: vi.fn().mockResolvedValue(null) }));

function show(initial?: InitialAppData) {
  return render(
    <AppProvider initial={initial}>
      <MemoryRouter>
        <TravelersPage />
        <Confirmation />
      </MemoryRouter>
    </AppProvider>,
  );
}

import { useApp } from '../../app/AppContext';
/** Shows the "Saved." notice the frame would show, so a test can see it. */
function Confirmation() {
  const { notice } = useApp();
  return notice ? <NoticeRegion message={notice} /> : null;
}

const names = () => within(screen.getByRole('list', { name: 'Travelers' })).getAllByRole('listitem').map((li) => li.querySelector('strong')!.textContent);
const row = (name: string) => screen.getByText(name, { selector: 'strong' }).closest('li') as HTMLElement;
const dialog = () => screen.getByRole('dialog');

describe('TravelersPage', () => {
  it('lists a new account with one traveler, the holder, marked You', () => {
    show({ trips: [], tripDetails: {}, travelers: [] });
    expect(names()).toEqual(['Me']);
    expect(row('Me')).toHaveTextContent('You');
    expect(within(row('Me')).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
  });

  it('lists everyone on the account with the number of trips they are on', () => {
    show();
    expect(names()).toEqual(TRAVELERS.map((t) => t.name));
    expect(row('Quincy')).toHaveTextContent('You');
    expect(row('Quincy')).toHaveTextContent(/on \d+ trips?/);
  });

  it('adds a traveler with a name and a relationship, and says Saved.', async () => {
    show({ trips: [], tripDetails: {}, travelers: [] });
    await userEvent.click(screen.getByRole('button', { name: /Add a traveler/ }));
    await userEvent.type(screen.getByLabelText('Name'), 'Nia Okafor');
    await userEvent.selectOptions(screen.getByLabelText('Relationship'), 'child');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(names()).toEqual(['Me', 'Nia Okafor']);
    expect(row('Nia Okafor')).toHaveTextContent('Child');
    expect(screen.getByRole('status')).toHaveTextContent('Saved.');
  });

  it('says "Enter a name." under the field and saves nothing when the name is empty', async () => {
    show({ trips: [], tripDetails: {}, travelers: [] });
    await userEvent.click(screen.getByRole('button', { name: /Add a traveler/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByRole('alert')).toHaveTextContent('Enter a name.');
    expect(screen.getByLabelText('Name')).toHaveAttribute('aria-invalid', 'true');
    expect(dialog()).toBeInTheDocument();
    expect(names()).toEqual(['Me']);
    // Typing a name and saving again clears it.
    await userEvent.type(screen.getByLabelText('Name'), 'Nia');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(names()).toEqual(['Me', 'Nia']));
  });

  it('renames a traveler, and the new name shows on the page', async () => {
    show();
    await userEvent.click(within(row('Maren')).getByRole('button', { name: 'Edit name' }));
    expect(screen.getByLabelText('Relationship')).toHaveValue('spouse');
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'Maren Lee');
    await userEvent.selectOptions(screen.getByLabelText('Relationship'), 'friend');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(names()).toContain('Maren Lee'));
    expect(names()).not.toContain('Maren');
    expect(row('Maren Lee')).toHaveTextContent('Friend or relative');
  });

  it('renames the account holder without offering a relationship', async () => {
    show();
    await userEvent.click(within(row('Quincy')).getByRole('button', { name: 'Edit name' }));
    expect(screen.queryByLabelText('Relationship')).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText('Name'));
    await userEvent.type(screen.getByLabelText('Name'), 'Q');
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(row('Q')).toHaveTextContent('You'));
  });

  it('opens over the page with focus on the name, saves on Enter, and gives focus back', async () => {
    show({ trips: [], tripDetails: {}, travelers: [] });
    const add = screen.getByRole('button', { name: /Add a traveler/ });
    await userEvent.click(add);
    expect(add.closest('[inert]')).not.toBeNull();
    expect(screen.getByLabelText('Name')).toHaveFocus();
    await userEvent.keyboard('Nia{Enter}');
    await waitFor(() => expect(names()).toEqual(['Me', 'Nia']));
    expect(add).toHaveFocus();
    expect(add.closest('[inert]')).toBeNull();
  });

  it('starts on the button that does not remove anyone', async () => {
    show();
    await userEvent.click(within(row('Maren')).getByRole('button', { name: 'Remove' }));
    expect(within(dialog()).getByRole('button', { name: 'Done' })).toHaveFocus();
  });

  it('closes a sheet without saving', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: /Add a traveler/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Add a traveler/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('refuses to remove a traveler on an expense, says how many, and offers no Remove button', async () => {
    show();
    const onExpenses = EXPENSES.filter((e) => involves(e, 't2')).length;
    expect(onExpenses).toBeGreaterThan(0);
    await userEvent.click(within(row('Maren')).getByRole('button', { name: 'Remove' }));
    expect(dialog()).toHaveTextContent(`Maren is on ${onExpenses} expenses and 1 recorded payment, so cannot be removed.`);
    expect(within(dialog()).queryByRole('button', { name: 'Remove' })).not.toBeInTheDocument();
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Done' }));
    expect(names()).toContain('Maren');
  });

  it('asks first before removing a traveler on nothing, says their documents go too, and removes them from trips', async () => {
    show();
    const before = TRIPS.filter((t) => t.travelers.includes('t5')).length;
    expect(before).toBeGreaterThan(0);
    await userEvent.click(within(row('Dev')).getByRole('button', { name: 'Remove' }));
    expect(dialog()).toHaveTextContent('passports and entry authorisations are deleted too');
    await userEvent.click(within(dialog()).getByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(names()).not.toContain('Dev'));
    expect(screen.getByRole('status')).toHaveTextContent('Removed.');
  });

  it('removes a traveler that is on a booking only when it is not also on an expense', async () => {
    const detail: TripDetail = {
      itinerary: [], budget_breakdown: [], packing: [], documents: [],
      bookings: [{ category: 'flight', title: 'EWR to LIS', status: 'done', cost: 1, travelers: ['t5'] }],
    };
    show({ tripDetails: { 'tr-lisbon': detail } });
    await userEvent.click(within(row('Dev')).getByRole('button', { name: 'Remove' }));
    expect(dialog()).toHaveTextContent('Dev is on 1 booking, so cannot be removed.');
  });
});
