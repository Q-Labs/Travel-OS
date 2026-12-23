import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Sheet } from './Sheet';

function Harness({ onClose }: { onClose: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button onClick={() => setOpen(true)}>Open</button>
      {open && (
        <Sheet title="Rename" onClose={() => { onClose(); setOpen(false); }}>
          <input aria-label="Name" data-autofocus />
        </Sheet>
      )}
    </>
  );
}

const open = async () => {
  const onClose = vi.fn();
  render(<Harness onClose={onClose} />);
  await userEvent.click(screen.getByRole('button', { name: 'Open' }));
  return onClose;
};

describe('Sheet', () => {
  // showModal, not the `open` attribute: it is what makes the page behind inert and keeps Tab inside.
  it('opens as a native modal named by its title, with focus on the marked control', async () => {
    const showModal = vi.spyOn(HTMLDialogElement.prototype, 'showModal');
    await open();
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog', { name: 'Rename' })).toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveFocus();
  });

  it('closes on Esc or a back gesture, which the browser reports as cancel', async () => {
    const onClose = await open();
    screen.getByRole('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('closes the native dialog before it is removed, so the browser gives focus back', async () => {
    const close = vi.spyOn(HTMLDialogElement.prototype, 'close');
    await open();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(close.mock.contexts.slice(-1)[0]).toBeInstanceOf(HTMLDialogElement);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes on a press outside, but not on a press inside that is let go outside', async () => {
    const onClose = await open();
    const dialog = screen.getByRole('dialog');
    await userEvent.pointer([{ keys: '[MouseLeft>]', target: screen.getByLabelText('Name') }, { keys: '[/MouseLeft]', target: dialog }]);
    await userEvent.click(screen.getByLabelText('Name'));
    expect(onClose).not.toHaveBeenCalled();
    await userEvent.click(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
