import { useCallback, useRef, useState } from 'react';
import type { DataError, Result } from '../lib/result';

/**
 * Runs a save for a form or a sheet and reports how it went (#73). While it is
 * out, `pending` is true; if it fails, `error` says why and the form stays open
 * with everything typed, and pressing the same button runs it again; if it
 * works, `onSaved` runs (close the sheet, show "Saved."). The result of the
 * save decides all of this: nothing here catches an exception or holds data
 * (decision 0005). A second press while one is out is ignored.
 */
export function useSubmit(save: () => Promise<Result<void>>, onSaved: () => void) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<DataError | null>(null);
  const running = useRef(false);

  const submit = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setPending(true);
    setError(null);
    const result = await save();
    running.current = false;
    setPending(false);
    if (result.ok) onSaved();
    else setError(result.error);
  }, [save, onSaved]);

  return { submit, pending, error };
}

/** The line a form shows when its save did not go through: "Not saved." and the reason. */
export function notSavedMessage(error: DataError): string {
  return `Not saved. ${error.message}`;
}
