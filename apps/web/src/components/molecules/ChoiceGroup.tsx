import type { ReactNode } from 'react';

/** One thing to choose: its value, its label, and anything to show before the label. */
export type Choice<T extends string> = { value: T; label: string; mark?: ReactNode };

/**
 * A row of buttons where exactly one is on: `segments` for switching a view or a
 * mode, `chips` for a filter, which wrap onto more lines. Each button says
 * whether it is on, and the group has a name, so the choice does not depend on
 * colour. Cobalt has neither yet (Q-Labs/cobalt#41), so this is local.
 */
export function ChoiceGroup<T extends string>({ label, look, choices, value, onChange }: {
  label: string;
  look: 'segments' | 'chips';
  choices: readonly Choice<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className={look === 'segments' ? 'segments' : 'chip-row'} role="group" aria-label={label}>
      {choices.map((c) => (
        <button
          key={c.value}
          type="button"
          className={look === 'segments' ? 'segment' : `filter-chip choice-chip${c.value === value ? ' active' : ''}`}
          aria-pressed={c.value === value}
          onClick={() => onChange(c.value)}
        >
          {c.mark}{c.label}
        </button>
      ))}
    </div>
  );
}
