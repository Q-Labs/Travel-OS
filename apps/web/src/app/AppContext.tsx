import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { EXPENSES, INBOX, INSIGHTS, SETTLEMENTS, TRAVELERS, TRIP_DETAILS, TRIPS } from '../lib/data';
import {
  deleteExpense,
  deleteInboxItem,
  deleteInsight,
  deleteSettlement,
  deleteTraveler,
  fetchExpenses,
  fetchInboxItems,
  fetchInboxToken,
  fetchInsights,
  fetchSettlements,
  fetchTravelers,
  fetchTripDetails,
  fetchTrips,
  subscribeAuthChange,
  subscribeInbox,
  upsertExpense,
  upsertSettlement,
  upsertTraveler,
  upsertTrip,
  upsertTripDetail,
} from '../lib/db';
import { DEMO_TODAY, startOfDay } from '../lib/clock';
import { DEMO } from '../lib/demo';
import type { RateQuote } from '../lib/clients/frankfurter';
import { priced, spentByTrip, stillNeedsRate } from '../lib/ledger';
import { fail, type DataError, type Result } from '../lib/result';
import type { AccentKey } from '../lib/accents';
import { holderFromEmail, initialsOf, removalBlock, travelerUsage, unreadableBlock, withHolder } from '../lib/travelers';
import { changeActivity as changedItinerary } from '../lib/itinerary';
import type { Activity, Booking, BookingStatus, Expense, InboxItem, Insight, Settlement, Traveler, Trip, TripDetail, TripStage } from '../lib/types';
import { useAccountData, type Account, type AccountPort, type Op } from './useAccountData';

/**
 * The data port the account loads through. Each call looks the db function up
 * when it is made, so a module that replaces only some of them in a test still
 * loads.
 */
const dbPort: AccountPort = {
  fetchTrips: (u) => fetchTrips(u),
  fetchTripDetails: (u) => fetchTripDetails(u),
  fetchInsights: (u) => fetchInsights(u),
  fetchInboxItems: (u) => fetchInboxItems(u),
  fetchTravelers: (u) => fetchTravelers(u),
  fetchInboxToken: (u) => fetchInboxToken(u),
  fetchExpenses: (u) => fetchExpenses(u),
  fetchSettlements: (u) => fetchSettlements(u),
  subscribeInbox: (u, onChange) => subscribeInbox(u, onChange),
};

type DensityKey = 'compact' | 'normal' | 'roomy';

type AppState = {
  trips: Trip[];
  tripDetails: Record<string, TripDetail>;
  insights: Insight[];
  inbox: InboxItem[];
  /** The account's people, the account holder first (marked self). Every screen that names a traveler reads this, never a fixed list. */
  travelers: Traveler[];
  /** Every trip's expenses, in the order they were added. */
  expenses: Expense[];
  /** The payments recorded between travelers. */
  settlements: Settlement[];
  /** What has been spent on a trip, in its own currency, from its expenses: the one "spent" figure every screen shows (#98). Null when the expenses did not load, so nothing passes for zero. */
  spentOn: (tripId: string) => number | null;
  /** Why the expenses and payments could not be read, or null when they could. */
  ledgerError: DataError | null;
  /** True while the expenses and payments are being read again. */
  ledgerLoading: boolean;
  /** How many expenses and payments could not be read, so are in no figure. */
  unreadableLedger: number;
  /** How many stored details, expenses and payments could not be read. Usage of a traveler is unknown while any are. */
  unreadableDetails: number;
  search: string;
  categoryFilter: string[];
  theme: 'light' | 'dark';
  accent: AccentKey;
  density: DensityKey;
  showInsights: boolean;
  tweaksOpen: boolean;
  showModal: boolean;
  showIntegrations: boolean;
  userId: string | null;
  /** The device's calendar day, read once when the app starts (the sample data's day while it runs on the sample data). Every date-based figure works from this. */
  today: Date;
  inboxToken: string | null;
  /** Why the account's data could not be read, or null when it could. A screen shows this instead of an empty list. */
  loadError: DataError | null;
  /** True until the account's data has been read, or has failed to be: while the session is looked up, then while the data is on its way. */
  loading: boolean;
  /** Why the last save did not go through, or null. Nothing is shown as saved until the server confirms it. */
  saveError: DataError | null;
};

type AppActions = {
  moveStage: (tripId: string, stage: TripStage) => void;
  updateTrip: (tripId: string, patch: Partial<Trip>) => void;
  /** Saves a new trip. The result says whether the server confirmed it; the trip shows only when it did, and a failure is left to the form to show. */
  addTrip: (trip: Trip) => Promise<Result<void>>;
  togglePacked: (tripId: string, idx: number) => void;
  toggleBookingStatus: (tripId: string, bookingId: string, status: BookingStatus) => void;
  /** Adds bookings to a trip, each replacing the one with its id if there is one. The result says whether the server confirmed it; a failure is left to the form to show. */
  saveBookings: (tripId: string, bookings: Booking[]) => Promise<Result<void>>;
  /** Adds something to one day of a trip's itinerary, and the day too if the itinerary does not have it. A failure is left to the sheet to show. */
  addActivity: (tripId: string, date: string, activity: Activity) => Promise<Result<void>>;
  /** Changes one thing on a day from what it was to `now`, or removes it when that is null. Refused when it no longer reads as it was, so a change made elsewhere is never overwritten. */
  changeActivity: (tripId: string, date: string, was: Activity, now: Activity | null) => Promise<Result<void>>;
  dismissInsight: (id: string) => void;
  dismissInboxItem: (id: string) => void;
  /** Takes a reviewed email out of the inbox. A failure is left to the screen to show. */
  removeInboxItem: (id: string) => Promise<Result<void>>;
  setSearch: (q: string) => void;
  toggleCategoryFilter: (key: string) => void;
  setTheme: (v: 'light' | 'dark') => void;
  setAccent: (v: AccentKey) => void;
  setDensity: (v: DensityKey) => void;
  setShowInsights: (v: boolean) => void;
  setTweaksOpen: (v: boolean | ((prev: boolean) => boolean)) => void;
  setShowModal: (v: boolean) => void;
  setShowIntegrations: (v: boolean) => void;
  searchedTrips: Trip[];
  /** Reads the account's data again, after a failed read. */
  reload: () => void;
  /** Clears the last save error. */
  dismissSaveError: () => void;
  /** Adds a traveler, or changes one with the same id. The result says whether the server confirmed it; a failure is left to the form to show. */
  saveTraveler: (traveler: Traveler) => Promise<Result<void>>;
  /** Adds an expense, or changes the one with the same id. The result says whether the server confirmed it; a failure is left to the form to show. */
  saveExpense: (expense: Expense) => Promise<Result<void>>;
  /** Records a rate on an expense that had none, on the expense as it stands when the save runs. Does nothing when `asked`, the expense the rate was looked up for, has been removed, priced, or moved to another currency or day since. */
  priceExpense: (asked: Expense, homeCurrency: string, quote: RateQuote) => Promise<Result<void>>;
  /** Removes an expense. A failure is left to the sheet to show. */
  removeExpense: (id: string) => Promise<Result<void>>;
  /** Records that one traveler paid another. No money moves. A failure is left to the screen to show. */
  recordPayment: (payment: Settlement) => Promise<Result<void>>;
  /** The ids of payments that were sent and not confirmed, by trip and pair of travelers. Kept here so that leaving the Budget tab does not forget one that may have reached the server. */
  unconfirmedPayments: Map<string, string>;
  /** Takes a recorded payment back. */
  removePayment: (id: string) => Promise<Result<void>>;
  /** Reads the expenses and payments again, after a failed read. */
  reloadLedger: () => void;
  /** Removes a traveler who is on no booking, expense or payment, and takes them off any trip. Refused with a reason otherwise. */
  removeTraveler: (id: string) => Promise<Result<void>>;
  /** Runs the save that last failed again ("Try again"). */
  retrySave: () => void;
  /** A short confirmation such as "Saved.", shown for a few seconds, or null. */
  notice: string | null;
  /** Shows a confirmation such as "Saved.". */
  notify: (message: string) => void;
};

/** The detail of a trip that has nothing stored yet. */
const NO_DETAIL: TripDetail = { itinerary: [], bookings: [], budget_breakdown: [], packing: [], documents: [] };

const Ctx = createContext<(AppState & AppActions) | null>(null);

/** The data `AppProvider` starts on, for the parts a caller wants to replace. */
export type InitialAppData = Partial<Pick<AppState, 'trips' | 'tripDetails' | 'insights' | 'inbox' | 'inboxToken' | 'travelers' | 'expenses' | 'settlements' | 'ledgerError' | 'ledgerLoading' | 'unreadableLedger' | 'loading'>> & {
  /** Pins "today" to this day, so a story or test can show a countdown on a chosen date. */
  today?: Date;
  /** Starts the app showing this read error, so a story or test can show that state. */
  loadError?: DataError;
  /** Starts the app showing this save error, so a story or test can show that state. */
  saveError?: DataError;
};

/**
 * Holds all of the app's state and every action that changes it, and provides
 * them to the tree. It starts on the fixtures, or on whatever `initial`
 * replaces, which is how a story or a test shows an empty app. When Supabase is
 * configured it swaps in the signed-in user's own data, empties it on sign-out,
 * keeps the inbox live, and writes each change back through `lib/db.ts`.
 */
export function AppProvider({ children, initial }: { children: React.ReactNode; initial?: InitialAppData }) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string[]>([]);
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [accent, setAccent] = useState<AccentKey>('cobalt');
  const [density, setDensity] = useState<DensityKey>('normal');
  const [showInsights, setShowInsights] = useState(true);
  const [tweaksOpen, setTweaksOpen] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showIntegrations, setShowIntegrations] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  // With a Supabase project configured the account is the user's own: it starts
  // empty, so no sample trip shows before it has loaded, and nothing is ever
  // written into it (#136). Without one, or in a demo build, the app runs on the
  // sample data.
  const [startingAccount] = useState<Account>(() => {
    const sample = DEMO || !import.meta.env['VITE_SUPABASE_URL'];
    return {
      trips: initial?.trips ?? (sample ? TRIPS : []),
      tripDetails: initial?.tripDetails ?? (sample ? TRIP_DETAILS : {}),
      insights: initial?.insights ?? (sample ? INSIGHTS : []),
      inbox: initial?.inbox ?? (sample ? INBOX : []),
      inboxToken: initial?.inboxToken ?? null,
      travelers: initial?.travelers ?? (sample ? TRAVELERS : []),
      lockedDetails: [],
      expenses: initial?.expenses ?? (sample ? EXPENSES : []),
      settlements: initial?.settlements ?? (sample ? SETTLEMENTS : []),
      ledgerError: initial?.ledgerError ?? null,
      unreadableLedger: initial?.unreadableLedger ?? 0,
    };
  });
  // One clock, read once. On the sample data it is the sample's own day, so the
  // fixtures' dates stay in step; on an account's own data it is the device's day (#134).
  const [today] = useState<Date>(() => initial?.today ?? (DEMO || !import.meta.env['VITE_SUPABASE_URL'] ? DEMO_TODAY : startOfDay()));
  const data = useAccountData({ userId, port: dbPort, initial: startingAccount });
  const { account, commit, reload } = data;
  // Until the session has been read there is no user yet, and nothing has loaded: a screen must not say "not found".
  const awaitingSession = !DEMO && Boolean(import.meta.env['VITE_SUPABASE_URL']) && userId === null;
  const loading = initial?.loading ?? (awaitingSession || data.loading);
  const [shownSaveError, setShownSaveError] = useState<DataError | null>(initial?.saveError ?? null);
  const loadError = data.loadError ?? initial?.loadError ?? null;
  const saveError = data.saveError ?? shownSaveError;
  const dismissSaveError = () => {
    setShownSaveError(null);
    data.dismissSaveError();
  };
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (notice === null) return;
    const timer = setTimeout(() => setNotice(null), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  const { trips, tripDetails, insights, inbox, inboxToken, expenses, settlements, ledgerError, unreadableLedger } = account;
  const unreadableDetails = account.lockedDetails.length + unreadableLedger + (ledgerError ? 1 : 0);
  const spent = useMemo(() => spentByTrip(trips, expenses), [trips, expenses]);
  const spentOn = (tripId: string) => (ledgerError ? null : spent[tripId] ?? 0);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const travelers = useMemo(
    () => withHolder(account.travelers, holderFromEmail(userEmail)),
    [account.travelers, userEmail],
  );

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  useEffect(() => {
    const m: Record<DensityKey, string> = { compact: '0.88', normal: '1', roomy: '1.15' };
    document.documentElement.style.fontSize = `${14 * Number(m[density])}px`;
  }, [density]);

  useEffect(() => {
    /* v8 ignore next -- Supabase env vars are absent in the test environment */
    if (!DEMO && !import.meta.env['VITE_SUPABASE_URL']) return;
    const sub = subscribeAuthChange((session) => {
      setUserId(session ? session.user.id : null);
      setUserEmail(session?.user.email ?? null);
    });
    return () => sub.unsubscribe();
  }, []);

  const searchedTrips = useMemo(() => {
    if (!search) return trips;
    const q = search.toLowerCase();
    return trips.filter(
      (t) =>
        t.destination.toLowerCase().includes(q) ||
        t.country.toLowerCase().includes(q) ||
        t.region.toLowerCase().includes(q),
    );
  }, [trips, search]);

  /** A change to one trip: `edit` makes the new version from the current one. */
  const tripOp = (tripId: string, edit: (trip: Trip) => Trip): Op => (a) => {
    const current = a.trips.find((t) => t.id === tripId);
    if (!current) return null;
    const next = edit(current);
    return {
      run: (uid) => upsertTrip(uid, next),
      apply: (acct) => ({ ...acct, trips: acct.trips.map((t) => (t.id === tripId ? next : t)) }),
    };
  };

  /**
   * A change to one trip's detail. A trip whose stored detail lost something
   * when it was read is not edited: saving would overwrite the original with
   * the partial copy. `edit` returns only the documents it changed, and only
   * those are sent (decision 0004). With nothing stored yet there is nothing to
   * change, unless the change can start from `blank`.
   */
  const detailOp = (tripId: string, edit: (detail: TripDetail) => Partial<TripDetail>, blank?: TripDetail): Op => (a) => {
    if (a.lockedDetails.includes(tripId)) {
      console.warn(`[app] not editing ${tripId}: part of its stored detail could not be read, and saving would overwrite it`);
      return null;
    }
    const current = a.tripDetails[tripId] ?? blank;
    if (!current) return null;
    const changes = edit(current);
    return {
      run: (uid) => upsertTripDetail(uid, tripId, changes),
      apply: (acct) => ({ ...acct, tripDetails: { ...acct.tripDetails, [tripId]: { ...current, ...changes } } }),
    };
  };

  // Each action hands its change to `commit`, which shows it only once the
  // server has confirmed it (at once when nobody is signed in).
  const moveStage = (tripId: string, stage: TripStage) =>
    // Stamped here so stale-stage insights have a persisted age to work from;
    // the fixture counters are never written back.
    void commit(tripOp(tripId, (t) => ({ ...t, stage, stage_changed_at: new Date().toISOString() })));

  const updateTrip = (tripId: string, patch: Partial<Trip>) =>
    void commit(tripOp(tripId, (t) => ({ ...t, ...patch })));

  // A form calls this and shows its own error, so the page does not show it too.
  // The same id on a second try finds the same row rather than adding another.
  const addTrip = (trip: Trip) =>
    commit(() => ({
      run: (uid) => upsertTrip(uid, trip),
      apply: (acct) => ({
        ...acct,
        trips: acct.trips.some((t) => t.id === trip.id) ? acct.trips : [...acct.trips, trip],
      }),
    }), { quiet: true });

  const togglePacked = (tripId: string, idx: number) =>
    void commit(detailOp(tripId, (d) => ({
      packing: d.packing.map((p, i) => (i === idx ? { ...p, packed: !p.packed } : p)),
    })));

  const toggleBookingStatus = (tripId: string, bookingId: string, status: BookingStatus) =>
    void commit(detailOp(tripId, (d) => ({
      bookings: d.bookings.map((b) => (b.id === bookingId ? { ...b, status } : b)),
    })));

  // Saved under the traveler's own id, so a second try after a lost reply changes the same row.
  const saveTraveler = (traveler: Traveler) =>
    commit(() => ({
      run: (uid) => upsertTraveler(uid, { ...traveler, initials: initialsOf(traveler.name) }),
      apply: (acct) => {
        const saved = { ...traveler, initials: initialsOf(traveler.name) };
        return {
          ...acct,
          travelers: acct.travelers.some((t) => t.id === traveler.id)
            ? acct.travelers.map((t) => (t.id === traveler.id ? saved : t))
            : [...acct.travelers, saved],
        };
      },
    }), { quiet: true });

  const removeTraveler = (id: string): Promise<Result<void>> => {
    const gone = travelers.find((t) => t.id === id);
    if (!gone) return Promise.resolve(fail('invalid', 'That traveler is no longer on the account.'));
    if (gone.relationship === 'self') return Promise.resolve(fail('invalid', 'The account holder cannot be removed.'));
    const block = unreadableBlock(gone.name, unreadableDetails) ?? removalBlock(gone.name, travelerUsage(id, { trips, details: tripDetails, expenses, settlements }));
    if (block) return Promise.resolve(fail('invalid', block));
    return commit((a) => {
      const onTrips = a.trips.filter((t) => t.travelers.includes(id));
      return {
        // The trips are saved first, then the traveler: a failure part-way leaves a
        // state the same press can finish (a trip that no longer lists them is harmless).
        run: async (uid) => {
          for (const trip of onTrips) {
            const saved = await upsertTrip(uid, { ...trip, travelers: trip.travelers.filter((x) => x !== id) });
            if (!saved.ok) return saved;
          }
          return deleteTraveler(uid, id);
        },
        apply: (acct) => ({
          ...acct,
          trips: acct.trips.map((t) => (t.travelers.includes(id) ? { ...t, travelers: t.travelers.filter((x) => x !== id) } : t)),
          travelers: acct.travelers.filter((t) => t.id !== id),
        }),
      };
    }, { quiet: true });
  };

  /** A list with `row` in place of the one that has its id, or at the end when none does. */
  const put = <T extends { id: string }>(rows: T[], row: T): T[] =>
    rows.some((r) => r.id === row.id) ? rows.map((r) => (r.id === row.id ? row : r)) : [...rows, row];

  /** An edit made in a form. Skipping it would pass for a save, so the form is told when the trip can't be edited. */
  const saveDetail = (tripId: string, edit: (detail: TripDetail) => Partial<TripDetail>): Promise<Result<void>> =>
    account.lockedDetails.includes(tripId)
      ? Promise.resolve(fail('invalid', 'Part of this trip could not be read, and saving would overwrite it.'))
      : commit(detailOp(tripId, edit, NO_DETAIL), { quiet: true });

  const saveBookings = (tripId: string, bookings: Booking[]) =>
    saveDetail(tripId, (d) => ({ bookings: bookings.reduce(put, d.bookings) }));

  const addActivity = (tripId: string, date: string, activity: Activity) =>
    saveDetail(tripId, ({ itinerary }) => ({
      itinerary: itinerary.some((d) => d.date === date)
        ? itinerary.map((d) => (d.date === date ? { ...d, activities: [...d.activities, activity] } : d))
        : [...itinerary, { day: itinerary.length + 1, date, summary: '', activities: [activity] }],
    }));

  const changeActivity = (tripId: string, date: string, was: Activity, now: Activity | null) =>
    changedItinerary(tripDetails[tripId]?.itinerary ?? [], date, was, now)
      ? saveDetail(tripId, ({ itinerary }) => ({ itinerary: changedItinerary(itinerary, date, was, now) ?? itinerary }))
      : Promise.resolve(fail('invalid', 'It has changed since you opened it. Close this and open it again.'));

  // The ledger's actions are each one write to one row (decision 0004). The
  // screen that takes the action shows its own error, so the page does not.
  const saveExpense = (expense: Expense) =>
    commit(() => ({
      run: (uid) => upsertExpense(uid, expense),
      apply: (acct) => ({ ...acct, expenses: put(acct.expenses, expense) }),
    }), { quiet: true });

  const priceExpense = (asked: Expense, homeCurrency: string, quote: RateQuote) =>
    commit((a) => {
      const now = a.expenses.find((e) => e.id === asked.id);
      if (!stillNeedsRate(now, asked, homeCurrency)) return null;
      const expense = priced(now, homeCurrency, quote);
      return {
        run: (uid) => upsertExpense(uid, expense),
        apply: (acct) => ({ ...acct, expenses: put(acct.expenses, expense) }),
      };
    }, { quiet: true });

  const removeExpense = (id: string) =>
    commit(() => ({
      run: (uid) => deleteExpense(uid, id),
      apply: (acct) => ({ ...acct, expenses: acct.expenses.filter((e) => e.id !== id) }),
    }), { quiet: true });

  const [unconfirmedPayments] = useState(() => new Map<string, string>());
  const recordPayment = (payment: Settlement) =>
    commit(() => ({
      run: (uid) => upsertSettlement(uid, payment),
      apply: (acct) => ({ ...acct, settlements: put(acct.settlements, payment) }),
    }), { quiet: true });

  const removePayment = (id: string) =>
    commit(() => ({
      run: (uid) => deleteSettlement(uid, id),
      apply: (acct) => ({ ...acct, settlements: acct.settlements.filter((s) => s.id !== id) }),
    }), { quiet: true });

  const dismissInsight = (id: string) =>
    void commit(() => ({
      run: (uid) => deleteInsight(uid, id),
      apply: (acct) => ({ ...acct, insights: acct.insights.filter((i) => i.id !== id) }),
    }));

  const inboxItemGone = (id: string) => () => ({
    run: (uid: string) => deleteInboxItem(uid, id),
    apply: (acct: Account) => ({ ...acct, inbox: acct.inbox.filter((i) => i.id !== id) }),
  });
  const removeInboxItem = (id: string) => commit(inboxItemGone(id), { quiet: true });
  const dismissInboxItem = (id: string) => void commit(inboxItemGone(id));

  const toggleCategoryFilter = (key: string) =>
    setCategoryFilter((f) => (f.includes(key) ? f.filter((x) => x !== key) : [...f, key]));

  return (
    <Ctx.Provider
      value={{
        trips, tripDetails, insights, inbox, travelers, unreadableDetails, search, categoryFilter,
        theme, accent, density, showInsights, tweaksOpen, showModal, showIntegrations,
        userId,
        today,
        inboxToken,
        loadError, loading, saveError, reload, dismissSaveError,
        retrySave: () => {
          setShownSaveError(null);
          data.retrySave();
        },
        notice, notify: setNotice,
        searchedTrips,
        saveTraveler, removeTraveler,
        expenses, settlements, spentOn, ledgerError, unreadableLedger,
        ledgerLoading: data.ledgerLoading || (initial?.ledgerLoading ?? false),
        reloadLedger: () => void data.reloadLedger(),
        saveExpense, priceExpense, removeExpense, recordPayment, removePayment, unconfirmedPayments,
        moveStage, updateTrip, addTrip, togglePacked, toggleBookingStatus, saveBookings, addActivity, changeActivity,
        dismissInsight, dismissInboxItem, removeInboxItem,
        setSearch, toggleCategoryFilter,
        setTheme, setAccent, setDensity, setShowInsights,
        setTweaksOpen, setShowModal, setShowIntegrations,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

/** Reads the app's state and actions. Throws when used outside `AppProvider`. */
export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
