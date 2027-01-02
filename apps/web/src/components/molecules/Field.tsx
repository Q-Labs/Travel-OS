import type { ReactNode } from 'react';

/** A labelled control with its error and its hint under it. The control points at them by `<id>-error` and `<id>-hint`. */
export function Field({ id, label, error, hint, children }: {
  id: string;
  label: string;
  error?: string | null;
  hint?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      {hint && <p id={`${id}-hint`} className="field-hint">{hint}</p>}
    </div>
  );
}
