import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { INBOX, INSIGHTS, TRIP_DETAILS, TRAVELERS, TRIPS } from '../lib/data';
import {
  deleteInboxItem,
  deleteInsight,
  fetchInboxItems,
  fetchInboxToken,
  fetchInsights,
  fetchTripDetails,
  fetchTrips,
  hasSeededData,
  seedFromFixtures,
  subscribeAuthChange,
  subscribeInbox,
  upsertTrip,
  upsertTripDetail,
} from '../lib/db';
import { unreadableDetailIds } from '../lib/rows';
import type { AccentKey } from '../lib/accents';
import type { InboxItem, Insight, Trip, TripDetail, TripStage } from '../lib/types';

type DensityKey = 'compact' | 'normal' | 'roomy';

type AppState = {
  trips: Trip[];
  tripDetails: Record<string, TripDetail>;
  insights: Insight[];
  inbox: InboxItem[];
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
  inboxToken: string | null;
};

type AppActions = {
  moveStage: (tripId: string, stage: TripStage) => void;
  updateTrip: (tripId: string, patch: Partial<Trip>) => void;
  addTrip: (trip: Trip) => void;
  togglePacked: (tripId: string, idx: number) => void;
  toggleBookingStatus: (tripId: string, idx: number, status: string) => void;
  dismissInsight: (id: string) => void;
  dismissInboxItem: (id: string) => void;
  assignInboxItem: (id: string) => void;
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
};

const Ctx = createContext<(AppState & AppActions) | null>(null);

/** The data `AppProvider` starts on, for the parts a caller wants to replace. */
export type InitialAppData = Partial<Pick<AppState, 'trips' | 'tripDetails' | 'insights' | 'inbox' | 'inboxToken'>>;

/**
 * Holds all of the app's state and every action that changes it, and provides
 * them to the tree. It starts on the fixtures, or on whatever `initial`
 * replaces, which is how a story or a test shows an empty app. When Supabase is
 * configured it swaps in the signed-in user's own data, empties it on sign-out,
 * keeps the inbox live, and writes each change back through `lib/db.ts`.
 */
export function AppProvider({ children, initial }: { children: React.ReactNode; initial?: InitialAppData }) {
  const [trips, setTrips] = useState<Trip[]>(initial?.trips ?? TRIPS);
  const [tripDetails, setTripDetails] = useState<Record<string, TripDetail>>(initial?.tripDetails ?? TRIP_DETAILS);
  const [insights, setInsights] = useState<Insight[]>(initial?.insights ?? INSIGHTS);
  const [inbox, setInbox] = useState<InboxItem[]>(initial?.inbox ?? INBOX);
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
  // Trips whose stored detail had something left out when it was read. Saving
  // one would overwrite the original with the partial copy, so edits are refused.
  const [lockedDetails, setLockedDetails] = useState<Set<string>>(new Set());
  const [inboxToken, setInboxToken] = useState<string | null>(initial?.inboxToken ?? null);

  useEffect(() => { document.documentElement.setAttribute('data-theme', theme); }, [theme]);
  useEffect(() => {
    const m: Record<DensityKey, string> = { compact: '0.88', normal: '1', roomy: '1.15' };
    document.documentElement.style.fontSize = `${14 * Number(m[density])}px`;
  }, [density]);

  useEffect(() => {
    /* v8 ignore next -- Supabase env vars are absent in the test environment */
    if (!import.meta.env['VITE_SUPABASE_URL']) return;
    let inboxSub: { unsubscribe: () => void } | null = null;
    const sub = subscribeAuthChange(async (session) => {
      inboxSub?.unsubscribe();
      inboxSub = null;
      if (!session) {
        setUserId(null);
        setInboxToken(null);
        setTrips([]);
        setTripDetails({});
        setLockedDetails(new Set());
        setInsights([]);
        setInbox([]);
        return;
      }
      const uid = session.user.id;
      setUserId(uid);
      const seeded = await hasSeededData(uid);
      if (!seeded) {
        await seedFromFixtures(uid, { trips: TRIPS, tripDetails: TRIP_DETAILS, insights: INSIGHTS, inbox: INBOX, travelers: TRAVELERS });
      }
      const [ts, ds, ins, inb, tok] = await Promise.all([
        fetchTrips(uid), fetchTripDetails(uid), fetchInsights(uid), fetchInboxItems(uid),
        fetchInboxToken(uid),
      ]);
      // Rows that did not match their schema are left out, not fatal. The screen
      // for saying so lands with the read results in #118; until then they are logged.
      const unreadable = [...ts.unreadable, ...ds.unreadable, ...ins.unreadable, ...inb.unreadable];
      if (unreadable.length > 0) console.warn('[app] unreadable rows:', unreadable);
      setTrips(ts.value);
      setTripDetails(ds.value);
      setLockedDetails(unreadableDetailIds(ds.unreadable));
      setInsights(ins.value);
      setInbox(inb.value);
      setInboxToken(tok);
      inboxSub = subscribeInbox(uid, (change) => {
        if (change.eventType === 'DELETE') {
          setInbox((ii) => ii.filter((i) => i.id !== change.id));
        } else if (change.eventType === 'INSERT') {
          setInbox((ii) => [...ii.filter((i) => i.id !== change.item.id), change.item]);
        } else {
          setInbox((ii) => ii.map((i) => (i.id === change.item.id ? change.item : i)));
        }
      });
    });
    return () => {
      inboxSub?.unsubscribe();
      sub.unsubscribe();
    };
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

  const moveStage = (tripId: string, stage: TripStage) =>
    setTrips((ts) => {
      // Stamped here so stale-stage insights have a persisted age to work from;
      // the fixture counters are never written back.
      const stamped = new Date().toISOString();
      const next = ts.map((t) =>
        t.id === tripId ? { ...t, stage, stage_changed_at: stamped } : t,
      );
      const updated = next.find((t) => t.id === tripId);
      if (userId && updated) void upsertTrip(userId, updated);
      return next;
    });

  const updateTrip = (tripId: string, patch: Partial<Trip>) =>
    setTrips((ts) => {
      const next = ts.map((t) => (t.id === tripId ? { ...t, ...patch } : t));
      const updated = next.find((t) => t.id === tripId);
      if (userId && updated) void upsertTrip(userId, updated);
      return next;
    });

  const addTrip = (trip: Trip) => {
    setTrips((ts) => {
      const next = [...ts, trip];
      if (userId) void upsertTrip(userId, trip);
      return next;
    });
  };

  /** True, and says so, when a trip's detail cannot be edited because part of it could not be read. */
  const detailLocked = (tripId: string): boolean => {
    if (!lockedDetails.has(tripId)) return false;
    console.warn(`[app] not editing ${tripId}: part of its stored detail could not be read, and saving would overwrite it`);
    return true;
  };

  const togglePacked = (tripId: string, idx: number) =>
    setTripDetails((d) => {
      if (detailLocked(tripId)) return d;
      const next = {
        ...d,
        [tripId]: {
          ...d[tripId],
          packing: d[tripId].packing.map((p, i) => (i === idx ? { ...p, packed: !p.packed } : p)),
        },
      };
      if (userId) void upsertTripDetail(userId, tripId, next[tripId]);
      return next;
    });

  const toggleBookingStatus = (tripId: string, idx: number, status: string) =>
    setTripDetails((d) => {
      if (detailLocked(tripId)) return d;
      const next = {
        ...d,
        [tripId]: {
          ...d[tripId],
          bookings: d[tripId].bookings.map((b, i) =>
            i === idx ? { ...b, status: status as import('../lib/types').BookingStatus } : b,
          ),
        },
      };
      if (userId) void upsertTripDetail(userId, tripId, next[tripId]);
      return next;
    });

  const dismissInsight = (id: string) => {
    setInsights((ii) => ii.filter((i) => i.id !== id));
    if (userId) void deleteInsight(userId, id);
  };

  const dismissInboxItem = (id: string) => {
    setInbox((ii) => ii.filter((i) => i.id !== id));
    if (userId) void deleteInboxItem(userId, id);
  };

  const assignInboxItem = (id: string) => {
    setInbox((ii) => ii.filter((i) => i.id !== id));
    if (userId) void deleteInboxItem(userId, id);
  };

  const toggleCategoryFilter = (key: string) =>
    setCategoryFilter((f) => (f.includes(key) ? f.filter((x) => x !== key) : [...f, key]));

  return (
    <Ctx.Provider
      value={{
        trips, tripDetails, insights, inbox, search, categoryFilter,
        theme, accent, density, showInsights, tweaksOpen, showModal, showIntegrations,
        userId,
        inboxToken,
        searchedTrips,
        moveStage, updateTrip, addTrip, togglePacked, toggleBookingStatus,
        dismissInsight, dismissInboxItem, assignInboxItem,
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
