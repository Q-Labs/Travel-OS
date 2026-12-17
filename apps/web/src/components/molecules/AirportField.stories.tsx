import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { AirportField } from './AirportField';

function Controlled({ initial, load }: { initial: string; load?: () => Promise<never> }) {
  const [value, setValue] = useState(initial);
  return <AirportField label="From" value={value} onChange={setValue} load={load} />;
}

const meta = { component: AirportField, render: (args) => <Controlled initial={args.value} load={args.load as never} /> } satisfies Meta<typeof AirportField>;
export default meta;
type Story = StoryObj<typeof meta>;

/** Empty. Focus it and type "lis", "lisbon" or "portela". */
export const Empty: Story = { args: { label: 'From', value: '', onChange: () => {} } };
/** A code that is in the list. */
export const KnownCode: Story = { args: { label: 'From', value: 'LIS', onChange: () => {} } };
/** A code that is not in the list is kept, with a line saying why its country and zone are unknown. Focus it to see the line. */
export const UnknownCode: Story = { args: { label: 'From', value: 'QQQ', onChange: () => {} } };
/** The airport list could not be loaded. Focus the field to see the message. */
export const ListFailed: Story = {
  args: { label: 'From', value: 'LIS', onChange: () => {}, load: () => Promise.reject(new Error('offline')) },
};
