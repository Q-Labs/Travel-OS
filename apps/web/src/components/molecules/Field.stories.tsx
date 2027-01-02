import type { Meta, StoryObj } from '@storybook/react-vite';
import { Input } from '@q-labs/cobalt';
import { Field } from './Field';

const meta = { component: Field, args: { id: 'field', label: 'Departure time', children: <Input id="field" type="time" /> } } satisfies Meta<typeof Field>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const WithHint: Story = { args: { hint: 'Local time in Lisbon (GMT+1)' } };
export const WithError: Story = { args: { error: 'Enter the time.', hint: 'Local time in Lisbon (GMT+1)' } };
