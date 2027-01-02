import { useId, useState } from 'react';
import { Input } from '@q-labs/cobalt';
import { loadAirports, resolveAirport, searchAirports, type AirportIndex } from '../../lib/airports';

/** Keeps the highlighted match in view. Defined once, so React calls it only when the highlight moves. */
const showActive = (el: HTMLLIElement | null) => el?.scrollIntoView({ block: 'nearest' });

/**
 * A text field for an airport. Typing a code, a city or part of an airport's
 * name lists matches; the arrow keys move through them and Enter picks one,
 * which puts its code in the field. Any text is accepted: a code that is not in
 * the list is kept, and a line under the field says that its country and time
 * zone are unknown. The airport list is requested the first time the field is
 * focused, not when it appears, so it stays out of the first download (#74).
 * `load` is the loader, replaceable in a story or test.
 */
export function AirportField({
  label,
  value,
  onChange,
  error,
  load = loadAirports,
}: {
  label: string;
  /** What is in the field: a code once one is picked, or whatever was typed. */
  value: string;
  onChange: (value: string) => void;
  /** What is wrong with the field, shown under it. */
  error?: string;
  load?: () => Promise<AirportIndex>;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const [index, setIndex] = useState<AirportIndex | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const matches = index && open ? searchAirports(index, value) : [];
  const showList = matches.length > 0;
  const lookup = index && value.trim() ? resolveAirport(index, value) : null;

  const ensureLoaded = () => {
    if (index) return;
    load().then(
      (loaded) => {
        setIndex(loaded);
        setFailed(false);
      },
      () => setFailed(true),
    );
  };

  const pick = (code: string) => {
    onChange(code);
    setOpen(false);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' && showList) {
      e.preventDefault();
      setActive((a) => (a + 1) % matches.length);
    } else if (e.key === 'ArrowUp' && showList) {
      e.preventDefault();
      setActive((a) => (a - 1 + matches.length) % matches.length);
    } else if (e.key === 'Enter' && showList) {
      e.preventDefault();
      pick(matches[active]!.code);
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="field airport-field">
      <label htmlFor={id}>{label}</label>
      <Input
        id={id}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${id}-${active}` : undefined}
        autoComplete="off"
        aria-invalid={error !== undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        value={value}
        placeholder="Code, city or airport name"
        onFocus={ensureLoaded}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
        onBlur={() => setOpen(false)}
      />
      <ul id={listId} role="listbox" aria-label={`${label} matches`} className="airport-list" hidden={!showList}>
        {matches.map((a, i) => (
          <li
            key={a.code}
            id={`${id}-${i}`}
            role="option"
            aria-selected={i === active}
            // The list can be taller than its box, so the match the arrow keys reach is scrolled to.
            ref={i === active ? showActive : undefined}
            className={i === active ? 'on' : undefined}
            // mousedown, not click: the field's blur would close the list before a click lands.
            onMouseDown={(e) => {
              e.preventDefault();
              pick(a.code);
            }}
          >
            <strong>{a.code}</strong> {a.name} <span>{a.city}, {a.country}</span>
          </li>
        ))}
      </ul>
      {error && <p id={`${id}-error`} className="field-error" role="alert">{error}</p>}
      {failed && <p className="airport-note" role="status">The airport list could not be loaded. What you typed is kept.</p>}
      {lookup && !lookup.known && !error && <p className="airport-note" role="status">Unknown airport. {lookup.reason}</p>}
    </div>
  );
}
