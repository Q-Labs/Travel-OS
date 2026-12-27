import type { ReactNode } from 'react';
import { Chip } from '@q-labs/cobalt';

/**
 * A named row of Cobalt chips where exactly one is on, for filtering a list. It
 * wraps onto more lines. A choice can show a `mark`, such as an avatar, before
 * its label.
 */
export function FilterChips<T extends string>({ label, choices, value, onChange }: {
  label: string;
  choices: readonly { value: T; label: string; mark?: ReactNode }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="chip-row" role="group" aria-label={label}>
      {choices.map((c) => (
        <Chip key={c.value} selected={c.value === value} onClick={() => onChange(c.value)}>{c.mark}{c.label}</Chip>
      ))}
    </div>
  );
}
