import { describe, expect, it } from 'vitest';
import { assignedExactly, draftFrom, splitFrom, type SplitDraft } from './splitDraft';

const draft = (over: Partial<SplitDraft> = {}): SplitDraft => ({ type: 'equal', among: ['t1', 't2'], shares: {}, exact: {}, ...over });

describe('draftFrom', () => {
  it('starts a new expense split equally between everyone given', () => {
    expect(draftFrom(null, ['t1', 't2'], 'USD')).toEqual(draft());
  });

  it('opens a stored split as it was', () => {
    expect(draftFrom({ type: 'equal', among: ['t2'] }, ['t1', 't2'], 'USD')).toEqual(draft({ among: ['t2'] }));
    expect(draftFrom({ type: 'shares', parts: { t1: 3, t2: 1 } }, ['t1'], 'USD')).toEqual(draft({ type: 'shares', shares: { t1: 3, t2: 1 } }));
    expect(draftFrom({ type: 'exact', parts: { t1: 34, t2: 17.5 } }, ['t1'], 'EUR')).toEqual(draft({ type: 'exact', exact: { t1: '34.00', t2: '17.50' } }));
    expect(draftFrom({ type: 'exact', parts: { t1: 3400 } }, ['t1'], 'JPY').exact).toEqual({ t1: '3400' });
  });
});

describe('splitFrom', () => {
  it('stores only the travelers who are in it, whatever was typed for the others', () => {
    expect(splitFrom(draft({ among: ['t1'] }), 'USD')).toEqual({ type: 'equal', among: ['t1'] });
    // One share each until changed.
    expect(splitFrom(draft({ type: 'shares', shares: { t1: 3, t9: 4 } }), 'USD')).toEqual({ type: 'shares', parts: { t1: 3, t2: 1 } });
    expect(splitFrom(draft({ type: 'exact', exact: { t1: '34', t9: '4' } }), 'USD')).toEqual({ type: 'exact', parts: { t1: 34, t2: 0 } });
  });
});

describe('assignedExactly', () => {
  it('adds up what is typed in minor units, an empty box counting as nothing', () => {
    expect(assignedExactly(draft({ type: 'exact', exact: { t1: '0.10', t2: '0.20' } }), 'USD')).toBe(30);
    expect(assignedExactly(draft({ type: 'exact', exact: { t1: '30' } }), 'USD')).toBe(3000);
  });

  it('is null when a box holds something that is not an amount', () => {
    expect(assignedExactly(draft({ type: 'exact', exact: { t1: 'x', t2: '5' } }), 'USD')).toBeNull();
  });
});
