import { Button } from '@q-labs/cobalt';
import { useApp } from '../../app/AppContext';
import { useSubmit } from '../../app/useSubmit';
import { fmtMoneyExact } from '../../lib/currency';
import type { Expense } from '../../lib/types';
import { Banner } from '../atoms/Banner';
import { Sheet } from '../molecules/Sheet';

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
    <Sheet title="Delete this expense?" onClose={onKeep}>
      <div className="modal-body">
        <p>
          {expense.description} ({fmtMoneyExact(expense.amount, expense.currency)}). Balances will be recalculated. This can’t be undone.
        </p>
      </div>
      {deleting.error && (
        <div className="sheet-error">
          <Banner tone="error">Not deleted. {deleting.error.message}</Banner>
        </div>
      )}
      <div className="modal-foot">
        <Button variant="ghost" data-autofocus onClick={onKeep}>Keep it</Button>
        <Button disabled={deleting.pending} onClick={() => void deleting.submit()}>{deleting.pending ? 'Deleting…' : 'Delete'}</Button>
      </div>
    </Sheet>
  );
}
