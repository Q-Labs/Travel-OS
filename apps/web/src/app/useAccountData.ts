import { QueryClient, useMutation, useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataPort, InboxChange } from '../lib/dataPort';
import { fail, ok, type DataError, type Result } from '../lib/result';
import { unreadableDetailIds } from '../lib/rows';
import type { Expense, InboxItem, Insight, Settlement, Traveler, Trip, TripDetail } from '../lib/types';

/** What the account loads and saves: its trips, their details, insights, inbox, routing token, and the trips whose stored detail lost something when read and so cannot be saved. */
export type Account = {
  trips: Trip[];
  tripDetails: Record<string, TripDetail>;
  insights: Insight[];
  inbox: InboxItem[];
  inboxToken: string | null;
  /** The people on the account, as saved. The account holder may not be among them yet; see `withHolder`. */
  travelers: Traveler[];
  lockedDetails: string[];
  /** Every trip's expenses, in the order they were added. */
  expenses: Expense[];
  /** The payments recorded between travelers. */
  settlements: Settlement[];
  /** Why the expenses and payments could not be read, or null when they could. The rest of the account still works without them. */
  ledgerError: DataError | null;
  /** How many expenses and payments were left out because they did not read. */
  unreadableLedger: number;
};

/** The ledger's part of the account. */
type LedgerPart = Pick<Account, 'expenses' | 'settlements' | 'ledgerError' | 'unreadableLedger'>;

/** The parts of the data port the account needs. */
export type AccountPort = Pick<
  DataPort,
  | 'fetchTrips' | 'fetchTripDetails' | 'fetchInsights' | 'fetchInboxItems' | 'fetchTravelers' | 'fetchInboxToken' | 'subscribeInbox'
  | 'fetchExpenses' | 'fetchSettlements'
>;

/** One change to the account: how to save it, and what it does to the account once saved. */
export type Change = {
  run: (userId: string) => Promise<Result<void>>;
  apply: (account: Account) => Account;
};

/** Works out a change from the account as it stands when the change's turn comes, or returns null when there is nothing to do. */
export type Op = (account: Account) => Change | null;

const EMPTY_LEDGER: LedgerPart = { expenses: [], settlements: [], ledgerError: null, unreadableLedger: 0 };
const EMPTY: Account = { trips: [], tripDetails: {}, insights: [], inbox: [], inboxToken: null, travelers: [], lockedDetails: [], ...EMPTY_LEDGER };

/**
 * Reads the expenses and the recorded payments. They come as a pair: balances
 * from one without the other would be wrong, so if either fails there are none,
 * and `ledgerError` says why. A failure here does not fail the account, because
 * the trips are still worth showing (the Expenses screen has its own error).
 */
async function loadLedger(port: AccountPort, userId: string): Promise<LedgerPart> {
  const [expenses, settlements] = await Promise.all([port.fetchExpenses(userId), port.fetchSettlements(userId)]);
  if (!expenses.ok) return { ...EMPTY_LEDGER, ledgerError: expenses.error };
  if (!settlements.ok) return { ...EMPTY_LEDGER, ledgerError: settlements.error };
  const unreadable = [...expenses.data.unreadable, ...settlements.data.unreadable];
  if (unreadable.length > 0) console.warn('[app] unreadable ledger rows:', unreadable);
  return {
    expenses: expenses.data.value, settlements: settlements.data.value,
    ledgerError: null, unreadableLedger: unreadable.length,
  };
}

/**
 * Loads one user's account through the port. A new account is empty: nothing is
 * ever written into it that the user did not put there (#136). If any read
 * but the ledger's fails the whole load fails with that error: a screen must say "could not
 * load", not show a partial account. Rows that did not match their schema are
 * left out and logged.
 */
async function loadAccount(port: AccountPort, userId: string): Promise<Result<Account>> {
  const [trips, details, insights, inbox, travelers, token, ledger] = await Promise.all([
    port.fetchTrips(userId), port.fetchTripDetails(userId), port.fetchInsights(userId),
    port.fetchInboxItems(userId), port.fetchTravelers(userId), port.fetchInboxToken(userId),
    loadLedger(port, userId),
  ]);
  if (!trips.ok) return trips;
  if (!details.ok) return details;
  if (!insights.ok) return insights;
  if (!inbox.ok) return inbox;
  if (!travelers.ok) return travelers;
  if (!token.ok) return token;
  const unreadable = [...trips.data.unreadable, ...details.data.unreadable, ...insights.data.unreadable, ...inbox.data.unreadable, ...travelers.data.unreadable];
  if (unreadable.length > 0) console.warn('[app] unreadable rows:', unreadable);
  return ok({
    trips: trips.data.value,
    tripDetails: details.data.value,
    // Nothing produces a price-drop alert, and an invented one about money is harmful (#137).
    insights: insights.data.value.filter((i) => i.type !== 'price_drop'),
    inbox: inbox.data.value,
    travelers: travelers.data.value,
    inboxToken: token.data,
    lockedDetails: [...unreadableDetailIds(details.data.unreadable)],
    ...ledger,
  });
}

/** Applies a Realtime inbox change to the account. */
function applyInboxChange(account: Account, change: InboxChange): Account {
  if (change.eventType === 'DELETE') {
    return { ...account, inbox: account.inbox.filter((i) => i.id !== change.id) };
  }
  const exists = account.inbox.some((i) => i.id === change.item.id);
  return {
    ...account,
    inbox: exists
      ? account.inbox.map((i) => (i.id === change.item.id ? change.item : i))
      : [...account.inbox, change.item],
  };
}

/**
 * The account's data and how it changes (decision 0005). TanStack Query loads
 * it, with its loading and failed states and a retry, and runs the saves one
 * after another. A signed-in change is shown only after the server confirms
 * it: if the save fails the account is unchanged and `saveError` says why.
 * With nobody signed in the change applies at once and nothing is sent, which
 * is how the app runs on sample data. The inbox stays live through the port.
 */
export function useAccountData({ userId, port, initial }: {
  userId: string | null;
  port: AccountPort;
  initial: Account;
}) {
  // The queries and saves below only run for a signed-in user; this stands in
  // for the id when there is none, so they need no check of their own.
  const uid = userId ?? '';
  const [client] = useState(
    () => new QueryClient({
      defaultOptions: {
        // 'always': with no connection a load or a save runs and fails at once,
        // as a result the screen can show (decision 0010, no offline queue).
        // The default would pause it until the browser reports it is online,
        // and this client is not mounted to hear that.
        queries: { retry: false, staleTime: Infinity, refetchOnWindowFocus: false, networkMode: 'always' },
        mutations: { networkMode: 'always' },
      },
    }),
  );
  // The account in hand, tagged with whose it is. Another user's account, or
  // none after signing out, reads as empty rather than as someone else's data.
  const [held, setHeld] = useState<{ owner: string | null; account: Account }>({ owner: null, account: initial });
  const heldRef = useRef(held);
  const current = useCallback(
    () => (heldRef.current.owner === userId ? heldRef.current.account : EMPTY),
    [userId],
  );
  const update = useCallback(
    (change: (account: Account) => Account) => {
      heldRef.current = { owner: userId, account: change(current()) };
      setHeld(heldRef.current);
    },
    [userId, current],
  );

  // Who is signed in now, for a save that finishes after the user has changed.
  const latestUser = useRef(userId);
  useEffect(() => { latestUser.current = userId; }, [userId]);
  // An account's cached read is dropped when its user signs out, so signing back
  // in reads it afresh instead of restoring a snapshot older than their saves.
  useEffect(() => () => {
    if (userId !== null) client.removeQueries({ queryKey: ['account', userId] });
  }, [userId, client]);

  const query = useQuery<Account, DataError>(
    {
      queryKey: ['account', userId],
      enabled: userId !== null,
      queryFn: async () => {
        const loaded = await loadAccount(port, uid);
        if (!loaded.ok) throw loaded.error;
        return loaded.data;
      },
    },
    client,
  );
  useEffect(() => {
    if (query.data) {
      heldRef.current = { owner: userId, account: query.data };
      setHeld(heldRef.current);
    }
  }, [query.data, userId]);

  useEffect(() => {
    if (userId === null || !query.isSuccess) return;
    const sub = port.subscribeInbox(userId, (change) => update((a) => applyInboxChange(a, change)));
    return () => sub.unsubscribe();
  }, [userId, query.isSuccess, port, update]);

  const mutation = useMutation<void, DataError, Op>(
    {
      scope: { id: 'account-writes' },
      mutationFn: async (op) => {
        const change = op(current());
        if (!change) return;
        const saved = await change.run(uid);
        if (!saved.ok) throw saved.error;
        // The save went through, but if someone else is signed in by now it is
        // not part of their account.
        if (latestUser.current !== userId) return;
        update(change.apply);
      },
    },
    client,
  );

  // Why the last failed save failed. Kept here rather than read from the
  // mutation, which only reports the most recent save: with two saves queued, a
  // failure of the first would be lost when the second worked.
  // A failure is stamped with the account it happened in, and shown or retried only
  // for that account: once someone else signs in, its banner and its retry are gone,
  // so "Try again" can never run on another account (#73).
  const [failure, setFailure] = useState<{ owner: string | null; error: DataError } | null>(null);
  const saveError = failure !== null && failure.owner === userId ? failure.error : null;
  const setSaveError = (error: DataError | null) => setFailure(error && { owner: userId, error });
  const inFlight = useRef(0);

  // The save that last failed, so "Try again" can run it again (#73).
  const lastFailed = useRef<{ owner: string | null; op: Op } | null>(null);

  /**
   * Saves a change. `quiet` is for a form that shows its own error inside
   * itself: the failure comes back in the result but is not also put in
   * `saveError`, so the page does not show it twice.
   */
  const commit = (op: Op, { quiet = false }: { quiet?: boolean } = {}): Promise<Result<void>> => {
    if (userId === null) {
      const change = op(current());
      if (change) update(change.apply);
      return Promise.resolve(ok(undefined));
    }
    // A save started with none waiting begins a fresh try, so an old notice goes.
    if (inFlight.current === 0) setSaveError(null);
    inFlight.current += 1;
    return mutation.mutateAsync(op).then(
      () => ok(undefined),
      (error: DataError) => {
        if (!quiet) {
          lastFailed.current = { owner: userId, op };
          setSaveError(error);
        }
        return fail(error.code, error.message);
      },
    ).finally(() => { inFlight.current -= 1; });
  };

  const [ledgerLoading, setLedgerLoading] = useState(false);
  /** Reads the ledger again after it failed, without touching the rest of the account. */
  const reloadLedger = async () => {
    if (userId === null) return;
    setLedgerLoading(true);
    const ledger = await loadLedger(port, userId);
    setLedgerLoading(false);
    if (latestUser.current === userId) update((a) => ({ ...a, ...ledger }));
  };

  return {
    ledgerLoading,
    reloadLedger,
    account: held.owner === userId ? held.account : EMPTY,
    loading: userId !== null && query.isPending,
    loadError: query.error ?? null,
    saving: mutation.isPending,
    saveError,
    commit,
    reload: () => { if (userId !== null) void query.refetch(); },
    dismissSaveError: () => {
      lastFailed.current = null;
      setSaveError(null);
    },
    /** Runs the save that last failed again, as it was first made. Nothing happens when none failed. */
    retrySave: () => {
      const failed = lastFailed.current;
      lastFailed.current = null;
      if (failed && failed.owner === userId) void commit(failed.op);
    },
  };
}
