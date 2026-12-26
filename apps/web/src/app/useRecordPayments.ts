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
 * why and runs the same thing again. A payment that failed may still have
 * reached the server, so its id is kept until one between the same two people
 * goes through: the next try replaces that row instead of adding a second.
 */
export function useRecordPayments(trip: Pick<Trip, 'id' | 'budget_currency'>) {
  const { recordPayment, removePayment, unconfirmedPayments, settlements, notify, today } = useApp();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ job: Job; message: string } | null>(null);

  const pairOf = (p: Settlement) => [trip.id, ...[p.from_traveler, p.to_traveler].sort()].join('|');

  const start = async (job: Job) => {
    setBusy(true);
    if (job.kind === 'record') unconfirmedPayments.set(pairOf(job.payment), job.payment.id);
    const result = job.kind === 'record' ? await recordPayment(job.payment) : await removePayment(job.payment.id);
    setBusy(false);
    setFailure(result.ok ? null : { job, message: `${WORDS[job.kind].failed} ${result.error.message}` });
    if (result.ok && job.kind === 'record') unconfirmedPayments.delete(pairOf(job.payment));
    if (result.ok) notify(WORDS[job.kind].done);
  };

  const markPaid = ({ from, to, amount }: SuggestedPayment) => {
    const next: Settlement = {
      id: crypto.randomUUID(), trip_id: trip.id, from_traveler: from, to_traveler: to,
      amount: fromMinor(amount, trip.budget_currency), currency: trip.budget_currency, paid_on: isoDate(today),
    };
    const sent = unconfirmedPayments.get(pairOf(next));
    // One that a reload has since shown is recorded: this is another payment.
    const reuse = sent !== undefined && !settlements.some((s) => s.id === sent);
    void start({ kind: 'record', payment: reuse ? { ...next, id: sent } : next });
  };

  const undo = (payment: Settlement) => void start({ kind: 'undo', payment });

  return {
    markPaid, undo, busy,
    failed: failure && { message: failure.message, again: () => void start(failure.job) },
  };
}
