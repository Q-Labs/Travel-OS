import type { HTMLInputTypeAttribute } from 'react';
import { Button, Input } from '@q-labs/cobalt';
import { normalizeCode, type AirportIndex } from '../../lib/airports';
import type { DraftProblem, SegmentDraft } from '../../lib/flightDraft';
import { zoneLabel } from '../../lib/time';
import { AirportField } from './AirportField';
import { Field } from './Field';

/** Whose clock a time is on, such as "Local time in Lisbon (GMT+1)". The zone's name depends on the day, and around a clock change on the time, so it waits for a day. */
function zoneHint(code: string, date: string, clock: string, airports: AirportIndex | null): string | null {
  const airport = airports?.byCode.get(normalizeCode(code) ?? '');
  if (!airport) return null;
  const zone = zoneLabel({ local: `${date}T${clock || '12:00'}`, zone: airport.zone });
  return `Local time in ${airport.city}${zone ? ` (${zone})` : ''}`;
}

/**
 * The fields of one flight segment. Times are typed as they are on the ticket,
 * and a hint names the airport whose clock they are on, so nobody converts
 * anything. Each of `problems` shows under the field it is about.
 */
export function SegmentFields({ legend, segment, problems, airports, onChange, onRemove }: {
  /** What names this group, such as "Segment 1". */
  legend: string;
  segment: SegmentDraft;
  problems: readonly DraftProblem[];
  airports: AirportIndex | null;
  /** Called with the one field that changed. */
  onChange: (change: Partial<SegmentDraft>) => void;
  /** Left out when the segment can't be removed. */
  onRemove?: () => void;
}) {
  const problemOf = (key: keyof SegmentDraft) => problems.find((p) => p.field === `${segment.id}-${key}`)?.message;

  const input = (key: keyof SegmentDraft, label: string, type: HTMLInputTypeAttribute, hint: string | null = null, placeholder?: string) => {
    const id = `${segment.id}-${key}`;
    const error = problemOf(key);
    return (
      <Field id={id} label={label} error={error} hint={hint}>
        <Input
          id={id}
          type={type}
          autoComplete="off"
          placeholder={placeholder}
          value={segment[key]}
          aria-invalid={error !== undefined}
          aria-describedby={[error && `${id}-error`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined}
          onChange={(e) => onChange({ [key]: e.target.value })}
        />
      </Field>
    );
  };

  return (
    <fieldset className="segment-fields">
      <legend>{legend}</legend>
      {onRemove && (
        <Button type="button" variant="ghost" size="sm" className="segment-remove" aria-label={`Remove ${legend.toLowerCase()}`} onClick={onRemove}>Remove</Button>
      )}
      {input('number', 'Flight number', 'text', null, 'TP 202')}
      <AirportField label="From" value={segment.from} error={problemOf('from')} onChange={(from) => onChange({ from })} />
      <AirportField label="To" value={segment.to} error={problemOf('to')} onChange={(to) => onChange({ to })} />
      <div className="field-pair field-pair-even">
        {input('departDate', 'Departure date', 'date')}
        {input('departTime', 'Departure time', 'time', zoneHint(segment.from, segment.departDate, segment.departTime, airports))}
      </div>
      <div className="field-pair field-pair-even">
        {input('arriveDate', 'Arrival date', 'date')}
        {input('arriveTime', 'Arrival time', 'time', zoneHint(segment.to, segment.arriveDate, segment.arriveTime, airports))}
      </div>
    </fieldset>
  );
}
