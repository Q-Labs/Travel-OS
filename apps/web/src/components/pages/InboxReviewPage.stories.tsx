import type { Meta, StoryObj } from '@storybook/react-vite';
import { Route, Routes } from 'react-router-dom';
import { InboxReviewPage } from './InboxReviewPage';

const meta = {
  component: InboxReviewPage,
  parameters: { layout: 'fullscreen' },
  render: () => (
    <Routes>
      <Route path="/app/inbox/:itemId" element={<InboxReviewPage />} />
    </Routes>
  ),
} satisfies Meta<typeof InboxReviewPage>;
export default meta;
type Story = StoryObj<typeof meta>;

/** A flight that is already on the Iceland trip. */
export const Default: Story = { parameters: { route: '/app/inbox/in-6' } };
export const NotInTheInbox: Story = { parameters: { route: '/app/inbox/gone' } };
export const Loading: Story = { parameters: { route: '/app/inbox/in-6', app: { inbox: [], loading: true } } };
