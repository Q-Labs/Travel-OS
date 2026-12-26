import { useState } from 'react';
import { isoDate } from '../lib/clock';
import { fromMinor } from '../lib/currency';
import type { SuggestedPayment } from '../lib/ledger';
import type { Settlement, Trip } from '../lib/types';
import { useApp } from './AppContext';

/** One thing to do to the recorded payments. */
type Job = { kind: 'record' | 'undo'; payment: Settlement };

const WORDS = {
  record: { done: 'Recorded. No money was moved.', failed: 'Not recorded.' },
  undo: { done: 'Payment removed.', failed: 'Not removed.' },
};

/**
 * Records a payment between travelers, or takes one back (#97). Nothing shows as
 * paid until the server confirms it. When it does not go through, `failed` says
 * why and runs the same thing again. A payment that failed keeps its id, also
 * when its own button is pressed again, so a lost reply never records it twice.
 */
export function useRecordPayments(trip: Pick<Trip, 'id' | 'budget_currency'>) {
  const { recordPayment, removePayment, notify, today } = useApp();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ job: Job; message: string } | null>(null);

  const start = async (job: Job) => {
    setBusy(true);
    const result = job.kind === 'record' ? await recordPayment(job.payment) : await removePayment(job.payment.id);
    setBusy(false);
    setFailure(result.ok ? null : { job, message: `${WORDS[job.kind].failed} ${result.error.message}` });
    if (result.ok) notify(WORDS[job.kind].done);
  };

  const markPaid = ({ from, to, amount }: SuggestedPayment) => {
    const next: Omit<Settlement, 'id'> = {
      trip_id: trip.id, from_traveler: from, to_traveler: to,
      amount: fromMinor(amount, trip.budget_currency), currency: trip.budget_currency, paid_on: isoDate(today),
    };
    const last = failure?.job.kind === 'record' ? failure.job.payment : null;
    const same = last !== null && last.from_traveler === from && last.to_traveler === to && last.amount === next.amount;
    void start({ kind: 'record', payment: same ? last : { ...next, id: crypto.randomUUID() } });
  };

  const undo = (payment: Settlement) => void start({ kind: 'undo', payment });

  return {
    markPaid, undo, busy,
    failed: failure && { message: failure.message, again: () => void start(failure.job) },
  };
}
