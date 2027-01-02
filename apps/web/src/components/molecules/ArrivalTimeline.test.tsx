import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { arrivalsOf } from '../../lib/arrivals';
import { TRAVELERS } from '../../lib/data';
import type { Booking } from '../../lib/types';
import { arrivalFlights, arrivalsTrip } from '../../storybook/arrivals';
import { ArrivalTimeline } from './ArrivalTimeline';

const show = (flights: Booking[]) =>
  render(<ArrivalTimeline windows={arrivalsOf(flights, arrivalsTrip.travelers).points[0].windows} travelers={TRAVELERS} />);
const noDeparture = (flight: Booking): Booking => ({ ...flight, segments: [{ ...flight.segments![0], departs: undefined }] });

it('draws a bar for each flight and marks the shared window, leaving out a flight with no departure time (#81)', () => {
  const [early, late, noon] = arrivalFlights;
  const { container } = show([early, late, noDeparture(noon)]);
  const timeline = screen.getByRole('img', { name: 'Timeline of each flight from departure to landing. The list below gives the same times.' });
  expect(timeline).toHaveTextContent('EWR › LIS 6:25 AM');
  expect(timeline).toHaveTextContent('YYZ › LIS 7:10 AM');
  expect(timeline).not.toHaveTextContent('LHR');
  expect(container.querySelectorAll('.arrival-band')).toHaveLength(2); // one window, drawn across both rows
});

it('is not there when no departure is known (#81)', () => {
  expect(show([noDeparture(arrivalFlights[0])]).container).toBeEmptyDOMElement();
});
