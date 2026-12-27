import { useEffect, useRef, useState } from 'react';
import { fetchRateOn, type RateQuote } from '../lib/clients/frankfurter';
import { isoDate } from '../lib/clock';

/** The day to ask a rate for: the day it was spent, or today when that is still ahead, because no rate exists for a day to come. */
export function rateDay(spentOn: string, today: Date): string {
  const now = isoDate(today);
  return spentOn < now ? spentOn : now;
}

/**
 * The exchange rate for an expense being edited. Each currency and day is asked
 * for once. A rate already recorded on the expense (`recorded`) answers for its
 * own currency and day, so opening an expense or renaming it never changes what
 * it was converted at (decision 0009). `state` is `ready` with a quote, `none`
 * when there is no rate, `loading` until it is known, and `unneeded` in the home
 * currency or with no date yet. `settled()` waits for the answer.
 */
export function useDatedRate({ from, to, spentOn, today, recorded }: {
  from: string;
  to: string;
  spentOn: string;
  today: Date;
  recorded: { currency: string; spentOn: string; quote: RateQuote } | null;
}) {
  const keyOf = (currency: string, day: string) => `${currency}|${day}`;
  const [quotes, setQuotes] = useState<Record<string, RateQuote | null>>(
    () => (recorded ? { [keyOf(recorded.currency, recorded.spentOn)]: recorded.quote } : {}),
  );
  const asked = useRef(new Map<string, Promise<RateQuote | null>>());
  const key = keyOf(from, spentOn);
  const needed = from !== to && spentOn !== '';
  const known = key in quotes;
  const day = rateDay(spentOn, today);

  useEffect(() => {
    if (!needed || known) return;
    const answer = asked.current.get(key) ?? fetchRateOn(from, to, day, (url, init) => fetch(url, init));
    asked.current.set(key, answer);
    void answer.then((quote) => setQuotes((q) => ({ ...q, [key]: quote })));
  }, [needed, known, key, from, to, day]);

  const quote = needed && known ? quotes[key] : null;
  const state = !needed ? 'unneeded' as const : !known ? 'loading' as const : quote ? 'ready' as const : 'none' as const;
  // While it is loading, the effect above has asked.
  const settled = async () => (state === 'loading' ? asked.current.get(key)! : quote);

  return { state, quote, settled };
}
