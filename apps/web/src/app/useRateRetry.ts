import { useState } from 'react';
import { fetchRateOn } from '../lib/clients/frankfurter';
import { isoDate } from '../lib/clock';
import { priced } from '../lib/ledger';
import type { Expense } from '../lib/types';
import { useApp } from './AppContext';
import { notSavedMessage } from './useSubmit';

/** The day to ask a rate for: the day it was spent, or today when that is still ahead, because no rate exists for a day to come. */
export function rateDay(spentOn: string, today: Date): string {
  const now = isoDate(today);
  return spentOn < now ? spentOn : now;
}

/**
 * Looks up the rate again for expenses that were saved without one, and saves
 * each with what it finds. `outcome` says why some are still without one, or is
 * empty.
 */
export function useRateRetry(unconverted: readonly Expense[], homeCurrency: string) {
  const { saveExpense, today } = useApp();
  const [pending, setPending] = useState(false);
  const [outcome, setOutcome] = useState('');

  const run = async () => {
    setPending(true);
    setOutcome('');
    let said = '';
    for (const expense of unconverted) {
      const quote = await fetchRateOn(expense.currency, homeCurrency, rateDay(expense.spent_on, today), (url, init) => fetch(url, init));
      if (quote === null) {
        said = 'Still no rate. Try again later, or enter one.';
        continue;
      }
      const saved = await saveExpense(priced(expense, homeCurrency, quote));
      if (!saved.ok) said = notSavedMessage(saved.error);
    }
    setOutcome(said);
    setPending(false);
  };

  return { run: () => void (pending || run()), pending, outcome };
}
