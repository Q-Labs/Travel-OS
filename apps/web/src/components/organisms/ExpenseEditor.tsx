import { useEffect, useRef, useState } from 'react';
import { Button, Input } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { rateDay, useDatedRate } from '../../app/useDatedRate';
import { notSavedMessage, useSubmit } from '../../app/useSubmit';
import { CURRENCIES, fmtMoneyExact, fmtMoneyIn, fmtRate, minorDigits, parseAmount, toMinor } from '../../lib/currency';
import type { RateQuote } from '../../lib/clients/frankfurter';
import { isoDate } from '../../lib/clock';
import { homeAmountAt, priced, splitTravelers } from '../../lib/ledger';
import { fail } from '../../lib/result';
import { draftFrom, splitFrom } from '../../lib/splitDraft';
import { travelerName } from '../../lib/travelers';
import type { Booking, Expense, Traveler, Trip } from '../../lib/types';
import { fmtDate } from '../../lib/utils';
import { Banner } from '../atoms/Banner';
import { Sheet } from '../molecules/Sheet';
import { SplitEditor, splitIsGood } from '../molecules/SplitEditor';
import { DeleteExpenseSheet } from './DeleteExpenseSheet';

const CATEGORIES = ['Transport', 'Food', 'Lodging', 'Activities', 'Flights', 'Other'];
const BOOKING_EXPENSE_CATEGORY: Record<Booking['category'], string> = {
  flight: 'Flights', lodging: 'Lodging', transport: 'Transport', dining: 'Food', activity: 'Activities', other: 'Other',
};

/** What the form holds, as typed. `payer` is empty only for an amount carried over with no payer. */
type Fields = { description: string; amount: string; currency: string; spentOn: string; category: string; payer: string };

/** An amount as text for a box: no symbol, and the currency's own number of decimals. */
const amountText = (amount: number, currency: string) => amount.toFixed(minorDigits(currency));

/** Reads a rate as typed, `1.085` or `1,085`. Null when it is not a number above zero. */
function parseRate(text: string): number | null {
  const plain = text.trim().replace(',', '.');
  return /^\d*\.?\d+$/.test(plain) && Number(plain) > 0 ? Number(plain) : null;
}

/** The travelers to offer: whoever is on the trip and whoever the expense already names, or the whole account for a trip with nobody on it yet. */
function peopleFor(trip: Trip, travelers: readonly Traveler[], expense: Expense | undefined) {
  const onTrip = trip.travelers.length > 0 ? trip.travelers : travelers.map((t) => t.id);
  const named = expense ? [...(expense.payer_id === null ? [] : [expense.payer_id]), ...splitTravelers(expense)] : [];
  return [...new Set([...onTrip, ...named])].map((id) => ({ id, name: travelerName(travelers, id) }));
}

/** A labelled control with its error under it. The control points at the error by `<id>-error`. */
function Field({ id, label, error, children }: { id: string; label: string; error?: string | null; children: React.ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
    </div>
  );
}

/**
 * The sheet that adds an expense, changes one (`expense` given) or starts one
 * from a booking (`booking` given). Another currency is converted at the rate for
 * the day it was spent, shown before saving and stored with the expense; with no
 * rate the expense is saved without a home amount and says so, and a rate can be
 * typed. A split that does not add up blocks the save and says by how much. A
 * save that does not go through keeps everything typed, and pressing Save again
 * sends the same id (#96).
 */
export function ExpenseEditor({ trip, categories, travelers, expense, booking, onClose }: {
  trip: Trip;
  /** The trip's planned budget categories, offered beside the usual ones. */
  categories: readonly string[];
  travelers: readonly Traveler[];
  expense?: Expense;
  booking?: Booking;
  onClose: () => void;
}) {
  const { saveExpense, notify, today } = useApp();
  const home = trip.budget_currency;
  // Made once, when the sheet opens, so a second press after a lost reply saves the same row.
  const [newExpenseId] = useState(() => crypto.randomUUID());
  const people = peopleFor(trip, travelers, expense);
  const [fields, setFields] = useState<Fields>(() => {
    if (expense) {
      return {
        description: expense.description, amount: amountText(expense.amount, expense.currency), currency: expense.currency,
        spentOn: expense.spent_on, category: expense.category, payer: expense.payer_id ?? '',
      };
    }
    const holder = travelers.find((t) => t.relationship === 'self' && people.some((p) => p.id === t.id));
    return {
      description: booking?.title ?? '',
      amount: booking ? amountText(booking.cost, home) : '',
      currency: home,
      // A trip still ahead has been paid for by now, not on the day of travel.
      spentOn: rateDay(booking?.travel_date || isoDate(today), today),
      category: booking ? BOOKING_EXPENSE_CATEGORY[booking.category] : 'Food',
      payer: (holder ?? people[0]).id,
    };
  });
  const [split, setSplit] = useState(() =>
    draftFrom(expense?.split ?? null, booking?.travelers?.length ? booking.travelers : people.map((p) => p.id), fields.currency));
  // The rate typed by hand; null until there is a box for it.
  const [typedRate, setTypedRate] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const savedWithoutRate = useRef(false);
  // Closing the form gives up a save that is still waiting for its rate: by the
  // time the rate comes, the expense may have been changed or deleted.
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => { closed.current = true; };
  }, []);

  const { currency, spentOn } = fields;
  const rate = useDatedRate({
    from: currency, to: home, spentOn, today,
    recorded: expense && expense.home_currency === home && expense.rate !== null && expense.rate_date !== null
      ? { currency: expense.currency, spentOn: expense.spent_on, quote: { rate: expense.rate, date: expense.rate_date } }
      : null,
  });
  const set = (change: Partial<Fields>) => setFields((f) => ({ ...f, ...change }));

  const amount = parseAmount(fields.amount, currency);
  const total = amount === null ? null : toMinor(amount, currency);
  const hasSplit = fields.payer !== '';
  const typing = rate.state !== 'unneeded' && (typedRate !== null || rate.state === 'none');
  const rateText = typing ? (typedRate ?? '').trim() : '';
  const handRate = parseRate(rateText);
  const handQuote: RateQuote | null = handRate === null ? null : { rate: handRate, date: rateDay(spentOn, today) };
  const quote = handQuote ?? rate.quote;

  const problems: Record<string, string | null> = {
    'expense-description': fields.description.trim() ? null : 'Say what it was for.',
    'expense-amount': amount !== null && amount > 0 ? null : 'Enter an amount above zero, such as 12.50.',
    'expense-rate': rateText !== '' && handRate === null ? 'Enter the rate as a number, such as 1.0850.' : null,
    'expense-date': spentOn ? null : 'Pick a date.',
    'expense-split': !hasSplit || splitIsGood(split, total, currency) ? null : 'The split does not add up.',
  };
  /** A field's error, once a save has been tried, with what the control needs to point at it. */
  const errorOf = (id: string) => (tried ? problems[id] : null);
  const invalid = (id: string) => (errorOf(id) ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` } : {});

  const saving = useSubmit(
    async () => {
      const used = handQuote ?? await rate.settled();
      if (closed.current) return fail('invalid', 'The form was closed.');
      const next = priced({
        id: expense?.id ?? newExpenseId,
        trip_id: trip.id,
        kind: expense?.kind ?? 'expense',
        description: fields.description.trim(),
        amount: amount!, // checked before a save is sent
        currency,
        spent_on: spentOn,
        category: fields.category,
        payer_id: fields.payer || null,
        split: hasSplit ? splitFrom(split, currency) : null,
        home_amount: null, home_currency: home, rate: null, rate_date: null,
        from_booking: expense?.from_booking ?? booking !== undefined,
      }, home, used);
      savedWithoutRate.current = next.home_amount === null;
      return saveExpense(next);
    },
    () => {
      onClose();
      notify(savedWithoutRate.current ? 'Saved without a rate, so it is not in the totals yet.' : 'Saved.');
    },
  );

  const save = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setTried(true);
    const first = Object.keys(problems).find((id) => problems[id] !== null);
    if (first) e.currentTarget.querySelector<HTMLElement>(`#${first}`)?.focus();
    else void saving.submit();
  };

  return (
    <>
      <Sheet title={expense ? 'Edit expense' : 'Add an expense'} onClose={onClose}>
        <form noValidate onSubmit={save}>
          <div className="modal-body">
            {booking && (
              <Banner tone="notice">
                Started from a booking: {booking.title}. The booking keeps its cost; this adds who paid and how it is split.
              </Banner>
            )}
            <Field id="expense-description" label="What was it for?" error={errorOf('expense-description')}>
              <Input
                id="expense-description" data-autofocus autoComplete="off" placeholder="Dinner, taxi, tickets"
                value={fields.description} onChange={(e) => set({ description: e.target.value })} {...invalid('expense-description')}
              />
            </Field>
            <div className="field-pair">
              <Field id="expense-amount" label="Amount" error={errorOf('expense-amount')}>
                <Input
                  id="expense-amount" className="amount-input" inputMode="decimal" autoComplete="off" placeholder="0"
                  value={fields.amount} onChange={(e) => set({ amount: e.target.value })} {...invalid('expense-amount')}
                />
              </Field>
              <Field id="expense-currency" label="Currency">
                <select
                  id="expense-currency"
                  value={currency}
                  // A typed rate was for the currency that was on.
                  onChange={(e) => { set({ currency: e.target.value }); setTypedRate(null); }}
                >
                  {[...new Set([home, ...CURRENCIES, currency])].map((code) => <option key={code}>{code}</option>)}
                </select>
              </Field>
            </div>
            {rate.state !== 'unneeded' && (
              <div className="rate">
                <p className="ledger-note" role="status">
                  {quote && (
                    <>
                      {amount !== null && `About ${fmtMoneyExact(homeAmountAt(amount, quote.rate, home), home)} at `}
                      {`${fmtMoneyIn(1, currency)} = ${fmtRate(quote.rate, home)}, the rate from ${fmtDate(quote.date, { month: 'short', day: 'numeric', year: 'numeric' })}. Saved with the expense.`}
                    </>
                  )}
                  {!quote && rate.state === 'loading' && 'Looking up the rate…'}
                  {!quote && rate.state === 'none' && 'Rate unavailable. You can save without one, and it stays out of the totals until there is a rate, or enter it here.'}
                </p>
                {typing ? (
                  <Field id="expense-rate" label={`What ${fmtMoneyIn(1, currency)} was worth in ${home}`} error={errorOf('expense-rate')}>
                    <Input
                      id="expense-rate" inputMode="decimal" autoComplete="off" placeholder="1.0850"
                      value={typedRate ?? ''} onChange={(e) => setTypedRate(e.target.value)} {...invalid('expense-rate')}
                    />
                  </Field>
                ) : (
                  rate.state === 'ready' && <Button type="button" variant="ghost" size="sm" onClick={() => setTypedRate('')}>Use a different rate</Button>
                )}
              </div>
            )}
            <div className="field-pair field-pair-even">
              <Field id="expense-date" label="Date" error={errorOf('expense-date')}>
                <Input id="expense-date" type="date" value={spentOn} onChange={(e) => set({ spentOn: e.target.value })} {...invalid('expense-date')} />
              </Field>
              <Field id="expense-category" label="Category">
                <select id="expense-category" value={fields.category} onChange={(e) => set({ category: e.target.value })}>
                  {[...new Set([...CATEGORIES, ...categories, fields.category])].map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
            </div>
            <Field id="expense-payer" label="Paid by">
              <select id="expense-payer" value={fields.payer} onChange={(e) => set({ payer: e.target.value })}>
                {expense?.kind === 'opening' && <option value="">No payer on file</option>}
                {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            {hasSplit
              ? <SplitEditor people={people} draft={split} total={total} currency={currency} tried={tried} sumId="expense-split" onChange={setSplit} />
              : <p className="ledger-note">Counts toward spent. Not in balances until someone is named as the payer.</p>}
            {expense && (
              <div>
                <Button type="button" variant="ghost" disabled={saving.pending} onClick={() => setDeleting(true)}>Delete expense</Button>
              </div>
            )}
          </div>
          {saving.error && (
            <div className="sheet-error">
              <Banner tone="error">{notSavedMessage(saving.error)}</Banner>
            </div>
          )}
          <div className="modal-foot">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving.pending}>{saving.pending ? 'Saving…' : 'Save expense'}</Button>
          </div>
        </form>
      </Sheet>
      {/* Over the form, not in place of it, so Keep it goes back to everything typed. */}
      {deleting && expense && <DeleteExpenseSheet expense={expense} onKeep={() => setDeleting(false)} onDeleted={onClose} />}
    </>
  );
}
