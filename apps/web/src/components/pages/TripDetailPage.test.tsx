import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { expect, it } from 'vitest';
import { AppProvider } from '../../app/AppContext';
import { TripDetailPage } from './TripDetailPage';

it('shows that a trip is loading, not that it was not found, until the account has loaded (#77)', () => {
  render(
    <MemoryRouter initialEntries={['/app/trip/tr-lisbon']}>
      <AppProvider initial={{ trips: [], loading: true }}>
        <Routes><Route path="/app/trip/:tripId" element={<TripDetailPage />} /></Routes>
      </AppProvider>
    </MemoryRouter>,
  );
  expect(screen.getByRole('status')).toHaveTextContent('Loading trip');
  expect(screen.queryByText('Trip not found.')).not.toBeInTheDocument();
});
