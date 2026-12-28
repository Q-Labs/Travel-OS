import { Banner, Button, Modal } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { useSubmit } from '../../app/useSubmit';
import { fmtMoneyExact } from '../../lib/currency';
import type { Expense } from '../../lib/types';

/** Asks before an expense is deleted, starting on the button that keeps it. When the delete does not go through it stays open, says why, and the same button tries again. */
export function DeleteExpenseSheet({ expense, onKeep, onDeleted }: { expense: Expense; onKeep: () => void; onDeleted: () => void }) {
  const { removeExpense, notify } = useApp();
  const deleting = useSubmit(
    () => removeExpense(expense.id),
    () => {
      onDeleted();
      notify('Expense deleted.');
    },
  );
  return (
    <Modal
      open
      variant="responsive"
      title="Delete this expense?"
      onClose={onKeep}
      footer={
        <>
          <Button variant="ghost" autoFocus onClick={onKeep}>Keep it</Button>
          <Button disabled={deleting.pending} onClick={() => void deleting.submit()}>{deleting.pending ? 'Deleting…' : 'Delete'}</Button>
        </>
      }
    >
      <div className="sheet-form">
        <p>
          {expense.description} ({fmtMoneyExact(expense.amount, expense.currency)}). Balances will be recalculated. This can’t be undone.
        </p>
        {deleting.error && <Banner tone="danger" title={`Not deleted. ${deleting.error.message}`} />}
      </div>
    </Modal>
  );
}
