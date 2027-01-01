import { describe, expect, it } from 'vitest';
import {
  readInboxItems,
  readInsights,
  readTravelers,
  readTripDetails,
  unreadableDetailIds,
  readTrips,
} from './rows';

const tripRow = {
  id: 'tr-lisbon', destination: 'Lisbon', region: 'Estremadura', country: 'Portugal',
  stage: 'planning', categories: ['couple'], start_date: '2026-09-12', end_date: '2026-09-20',
  date_approx: null, budget_total: 6800, budget_spent: 1200, budget_currency: 'USD',
  travelers: ['t1', 't2'], cover_hue: 30, cover_label: 'azulejo', notes: 'n', nights: 8,
};

const emptyDocs = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [], splits: null };
const booking = { id: 'bk-1', category: 'flight', title: 'LIS', status: 'done', cost: 100 };

describe('readTrips', () => {
  it('folds the flat cover columns back into a nested object', () => {
    const { value, unreadable } = readTrips([{ ...tripRow, created_days_ago: 40, days_in_stage: 12 }]);
    expect(unreadable).toEqual([]);
    expect(value[0].cover).toEqual({ hue: 30, label: 'azulejo' });
    expect(value[0].created_days_ago).toBe(40);
    expect(value[0].daysInStage).toBe(12);
  });

  it('leaves the optional age columns undefined when absent', () => {
    const [trip] = readTrips([tripRow]).value;
    expect(trip.created_days_ago).toBeUndefined();
    expect(trip.daysInStage).toBeUndefined();
  });

  it('reports a row it cannot read and keeps the others, without throwing', () => {
    const { value, unreadable } = readTrips([{ ...tripRow, id: 'tr-bad', stage: 'someday' }, tripRow]);
    expect(value.map((t) => t.id)).toEqual(['tr-lisbon']);
    expect(unreadable).toEqual([
      { table: 'trips', id: 'tr-bad', path: 'stage', message: expect.any(String) },
    ]);
  });

  it('reports a row with no id under a null id, and a row that is not an object', () => {
    const { value, unreadable } = readTrips([{ destination: 'x' }, null]);
    expect(value).toEqual([]);
    expect(unreadable.map((u) => u.id)).toEqual([null, null]);
  });

  it('names the root when the whole row is the wrong shape', () => {
    expect(readTrips(['nope']).unreadable[0].path).toBe('(row)');
  });
});

describe('readTripDetails', () => {
  it('keys the details by trip id', () => {
    const { value, unreadable } = readTripDetails([{ trip_id: 'tr-1', ...emptyDocs }]);
    expect(unreadable).toEqual([]);
    expect(value['tr-1'].bookings).toEqual([]);
  });

  it('leaves out the old typed splits and spent figures, which the ledger replaced (#98)', () => {
    const { value, unreadable } = readTripDetails([{
      trip_id: 'tr-1', ...emptyDocs, budget_breakdown: [{ category: 'Food', total: 50, spent: 9 }],
      splits: [{ travelerId: 't1', paid: 'x', share: 5 }],
    }]);
    expect(value['tr-1']).not.toHaveProperty('splits');
    expect(value['tr-1'].budget_breakdown).toEqual([{ category: 'Food', total: 50 }]);
    expect(unreadable).toEqual([]);
  });

  it('gives back a flight, a stay and who is on them exactly as they were saved (#76)', () => {
    const lisbon = (local: string) => ({ local, zone: 'Europe/Lisbon' });
    const bookings = [
      {
        ...booking, travelers: ['t2', 't5'],
        segments: [
          { id: 'sg-1', carrier: 'LH', number: '471', from: 'YYZ', to: 'FRA', departs: { local: '2026-09-12T17:55', zone: 'America/Toronto' }, arrives: { local: '2026-09-13T07:25', zone: 'Europe/Berlin' } },
          { id: 'sg-2', carrier: 'LH', number: '1166', from: 'FRA', to: 'LIS', departs: { local: '', zone: 'Europe/Berlin' }, arrives: lisbon('2026-09-13') },
        ],
      },
      { ...booking, id: 'bk-2', category: 'lodging', start: lisbon('2026-09-13T15:00'), end: lisbon('2026-09-18T11:00'), place: 'Rua dos Remédios 12' },
      { ...booking, id: 'bk-3' },
    ];
    const { value, unreadable } = readTripDetails([{ trip_id: 'tr-1', ...emptyDocs, bookings }]);
    expect(value['tr-1'].bookings).toEqual(bookings);
    expect(unreadable).toEqual([]);
  });

  it('keeps a trip whose bookings document has one bad booking, and reports that booking', () => {
    const { value, unreadable } = readTripDetails([
      { trip_id: 'tr-1', ...emptyDocs, bookings: [booking, { ...booking, cost: 'lots' }, booking] },
    ]);
    expect(value['tr-1'].bookings).toHaveLength(2);
    expect(unreadable).toEqual([
      { table: 'trip_details', id: 'tr-1', path: 'bookings[1].cost', message: expect.any(String) },
    ]);
  });

  it('treats a column that is not a list as unreadable, and loads it empty', () => {
    const { value, unreadable } = readTripDetails([
      { trip_id: 'tr-1', ...emptyDocs, packing: { not: 'a list' } },
    ]);
    expect(value['tr-1'].packing).toEqual([]);
    expect(unreadable).toEqual([
      { table: 'trip_details', id: 'tr-1', path: 'packing', message: 'Expected a list' },
    ]);
  });

  it('drops a row that has no trip id, and a row that is not an object', () => {
    const { value, unreadable } = readTripDetails([{ ...emptyDocs }, null]);
    expect(value).toEqual({});
    expect(unreadable).toEqual([
      { table: 'trip_details', id: null, path: 'trip_id', message: 'Expected a trip id' },
      { table: 'trip_details', id: null, path: 'trip_id', message: 'Expected a trip id' },
    ]);
  });
});

describe('readInsights', () => {
  const row = { id: 'i1', trip_id: 'tr-1', type: 'weather', severity: 'info', title: 'T', body: 'B' };

  it('reads an insight and drops the bookkeeping columns', () => {
    const { value } = readInsights([{ ...row, user_id: 'u1', generated: true, dismissed_at: null }]);
    expect(value).toEqual([row]);
  });

  it('reports an insight with an unknown type', () => {
    const { value, unreadable } = readInsights([{ ...row, type: 'rumour' }]);
    expect(value).toEqual([]);
    expect(unreadable[0]).toMatchObject({ table: 'insights', id: 'i1', path: 'type' });
  });
});

describe('readTravelers', () => {
  it('reads a traveler and reports one with no name', () => {
    const t = { id: 't1', name: 'Q', relationship: 'self', initials: 'Q' };
    const { value, unreadable } = readTravelers([t, { ...t, id: 't2', name: undefined }]);
    expect(value).toEqual([t]);
    expect(unreadable[0]).toMatchObject({ table: 'travelers', id: 't2', path: 'name' });
  });
});

describe('readInboxItems', () => {
  const row = {
    id: 'in-1', source: 'email', vendor: 'Airbnb', subject: 'Confirmed',
    from_address: 'automated@airbnb.com', received_ago: '12 min ago',
    status: 'parsed', parsed: null,
  };

  it('renames the from_address column', () => {
    const [item] = readInboxItems([row]).value;
    expect(item.from).toBe('automated@airbnb.com');
    expect(item.suggested_trip).toBeUndefined();
  });

  it('reports an item whose parsed document is malformed', () => {
    const { value, unreadable } = readInboxItems([{ ...row, parsed: { type: 'flight', title: 'x' } }]);
    expect(value).toEqual([]);
    expect(unreadable[0]).toMatchObject({ table: 'inbox_items', id: 'in-1' });
    expect(unreadable[0].path).toMatch(/^parsed/);
  });
});

describe('unreadableDetailIds', () => {
  it('names the trips whose stored detail had something left out, once each', () => {
    const { unreadable } = readTripDetails([
      { trip_id: 'tr-1', ...emptyDocs, bookings: [{ ...booking, cost: 'x' }, { ...booking, cost: 'y' }] },
      { trip_id: 'tr-2', ...emptyDocs },
    ]);
    expect(unreadableDetailIds(unreadable)).toEqual(new Set(['tr-1']));
  });

  it('ignores unreadable rows of other tables and rows with no id', () => {
    expect(unreadableDetailIds([
      { table: 'trips', id: 'tr-9', path: 'stage', message: 'm' },
      { table: 'trip_details', id: null, path: 'trip_id', message: 'm' },
    ])).toEqual(new Set());
  });
});
