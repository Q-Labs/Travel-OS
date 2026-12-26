import { Avatar, Button, Input } from '@q-labs/cobalt';
import { fmtMoneyExact, fromMinor } from '../../lib/currency';
import { shareOut } from '../../lib/ledger';
import { assignedExactly, sharesOf, splitFrom, type SplitDraft } from '../../lib/splitDraft';
import type { Traveler } from '../../lib/types';
import { Icon } from '../atoms/Icon';
import { ChoiceGroup } from './ChoiceGroup';

const TYPES: { value: SplitDraft['type']; label: string }[] = [
  { value: 'equal', label: 'Equally' },
  { value: 'shares', label: 'By share' },
  { value: 'exact', label: 'By amount' },
];
const HINTS: Record<SplitDraft['type'], string> = {
  equal: 'Untick anyone who wasn’t part of it.',
  shares: 'Give someone more shares if they are covering others, for example a parent paying for children.',
  exact: 'Enter what each person owes. The amounts must add up to the total.',
};

/** The line under the split: how it adds up, and whether that stops the expense being saved. `total` is null until an amount is typed. */
function sumLine(draft: SplitDraft, total: number | null, currency: string): { text: string; bad: boolean } {
  const { among, type } = draft;
  if (among.length === 0) return { text: 'Tick at least one person.', bad: true };
  if (type === 'equal') return { text: `Split equally between ${among.length}`, bad: false };
  if (type === 'shares') return { text: `${among.reduce((n, id) => n + sharesOf(draft, id), 0)} shares in total`, bad: false };
  const assigned = assignedExactly(draft, currency);
  if (assigned === null) return { text: 'Enter each amount as a number', bad: true };
  const left = (total ?? 0) - assigned;
  if (left === 0) return { text: 'Adds up to the total', bad: false };
  const by = fmtMoneyExact(fromMinor(Math.abs(left), currency), currency);
  return { text: left > 0 ? `${by} still to assign` : `${by} too much`, bad: true };
}

/** Whether a split can be saved for an amount, in minor units. */
export function splitIsGood(draft: SplitDraft, total: number | null, currency: string): boolean {
  return !sumLine(draft, total, currency).bad;
}

/**
 * Chooses how an expense is split: equally, by share or by exact amount, among
 * some or all of the travelers. What each person's part comes to shows as it is
 * changed. A split that does not add up says by how much, and once a save has
 * been tried (`tried`) the line is an alert (#96).
 */
export function SplitEditor({ people, draft, total, currency, tried, sumId, onChange }: {
  people: readonly Pick<Traveler, 'id' | 'name'>[];
  draft: SplitDraft;
  /** The expense's amount in minor units, or null while it is not an amount. */
  total: number | null;
  currency: string;
  tried: boolean;
  /** The id of the line that says how it adds up, so a blocked save can move focus to it. */
  sumId: string;
  onChange: (draft: SplitDraft) => void;
}) {
  const { among, type } = draft;
  const sum = sumLine(draft, total, currency);
  const wrong = sum.bad && tried;
  // With exact amounts the person's own figure is in the box already.
  const parts = type !== 'exact' && total !== null && among.length > 0 ? shareOut(splitFrom(draft, currency), total, currency) : {};
  // In the order they are listed, so the same choice always stores the same split.
  const toggle = (id: string) => onChange({
    ...draft,
    among: people.map((p) => p.id).filter((p) => (p === id ? !among.includes(p) : among.includes(p))),
  });
  const setShares = (id: string, shares: number) => onChange({ ...draft, shares: { ...draft.shares, [id]: shares } });

  return (
    <fieldset className="split">
      <legend>Split</legend>
      <ChoiceGroup label="How to split" look="segments" choices={TYPES} value={type} onChange={(next) => onChange({ ...draft, type: next })} />
      <p className="ledger-note">{HINTS[type]}</p>
      {people.map(({ id, name }) => {
        const included = among.includes(id);
        const shares = sharesOf(draft, id);
        return (
          <div key={id} className="split-row">
            <button type="button" className="split-who" role="checkbox" aria-checked={included} aria-label={name} onClick={() => toggle(id)}>
              <span className="split-box" aria-hidden="true">{included && <Icon.Check />}</span>
              <Avatar name={name} size="sm" aria-hidden="true" />
              <span>{name}</span>
            </button>
            {included && type === 'shares' && (
              <span className="stepper" role="group" aria-label={`Shares for ${name}`}>
                <Button type="button" variant="ghost" size="sm" aria-label={`Fewer shares for ${name}`} disabled={shares === 1} onClick={() => setShares(id, shares - 1)}>−</Button>
                <output>{shares}</output>
                <Button type="button" variant="ghost" size="sm" aria-label={`More shares for ${name}`} onClick={() => setShares(id, shares + 1)}>+</Button>
              </span>
            )}
            {included && type === 'exact' && (
              <Input
                className="split-exact"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`Amount for ${name}`}
                aria-invalid={wrong}
                aria-describedby={sumId}
                placeholder="0"
                value={draft.exact[id] ?? ''}
                onChange={(e) => onChange({ ...draft, exact: { ...draft.exact, [id]: e.target.value } })}
              />
            )}
            {parts[id] !== undefined && <span className="split-part">{fmtMoneyExact(fromMinor(parts[id], currency), currency)}</span>}
          </div>
        );
      })}
      <p id={sumId} className={`split-sum${wrong ? ' is-bad' : ''}`} role={wrong ? 'alert' : undefined} tabIndex={-1}>{sum.text}</p>
    </fieldset>
  );
}
