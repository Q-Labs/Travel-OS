import { useState } from 'react';
import { fetchRateOn } from '../lib/clients/frankfurter';
import type { Expense } from '../lib/types';
import { useApp } from './AppContext';
import { rateDay } from './useDatedRate';
import { notSavedMessage } from './useSubmit';

/**
 * Looks up the rate again for expenses that were saved without one, and saves
 * each with what it finds. An edit or a delete made meanwhile wins (`priceExpense`). `outcome` says why some are still without one, or is
 * empty.
 */
export function useRateRetry(unconverted: readonly Expense[], homeCurrency: string) {
  const { priceExpense, today } = useApp();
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
      const saved = await priceExpense(expense, homeCurrency, quote);
      if (!saved.ok) said = notSavedMessage(saved.error);
    }
    setOutcome(said);
    setPending(false);
  };

  return { run: () => void (pending || run()), pending, outcome };
}
