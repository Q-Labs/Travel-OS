import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { fixtureTravelers } from '../../storybook/fixtures';
import { SplitEditor } from './SplitEditor';

const meta = {
  component: SplitEditor,
  args: {
    people: fixtureTravelers, total: 6800, currency: 'EUR', tried: false, sumId: 'split-sum', onChange: () => {},
    draft: { type: 'equal', among: ['t1', 't2', 't5'], shares: {}, exact: {} },
  },
  // Holds the draft, as the expense form does, so every control works.
  render: function Editing(args) {
    const [draft, setDraft] = useState(args.draft);
    return <SplitEditor {...args} draft={draft} onChange={setDraft} />;
  },
} satisfies Meta<typeof SplitEditor>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Equally: Story = {};
export const ByShare: Story = { args: { draft: { type: 'shares', among: ['t1', 't2', 't5'], shares: { t1: 3 }, exact: {} } } };
export const ByAmount: Story = { args: { draft: { type: 'exact', among: ['t1', 't2', 't5'], shares: {}, exact: { t1: '34.00', t2: '17.00', t5: '17.00' } } } };
/** After pressing Save with amounts that do not add up. */
export const DoesNotAddUp: Story = {
  args: { tried: true, draft: { type: 'exact', among: ['t1', 't2', 't5'], shares: {}, exact: { t1: '30.00', t2: '15.00', t5: '15.00' } } },
};
/** After pressing Save with nobody ticked. */
export const NobodyTicked: Story = { args: { tried: true, draft: { type: 'equal', among: [], shares: {}, exact: {} } } };
