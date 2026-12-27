<?php

namespace App\Services\Recurring;

use App\Enums\RecurringOccurrenceStatus;
use App\Models\Account;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use Illuminate\Validation\ValidationException;

/**
 * The user's answer to a due date that waits for its amount: what it came to,
 * or that it did not happen this time.
 */
class RecurringAnswers
{
    public function __construct(private RecurringRecorder $recorder) {}

    /**
     * Record it on its due date. The amount is suggested from then on, unless
     * a later date was already answered.
     *
     * @param  int  $amount  in minor units, positive: the series says which way the money goes
     */
    public function confirm(RecurringOccurrence $occurrence, int $amount): Transaction
    {
        return $this->recorder->atomically(function () use ($occurrence, $amount): Transaction {
            $waiting = $this->lockWaiting($occurrence);
            $account = $this->accountFor($waiting);
            $signedAmount = $waiting->amount < 0 ? -$amount : $amount;

            $this->suggestFromNowOn($waiting, $signedAmount);

            return $this->recorder->writeTransaction($waiting, $account, $signedAmount);
        });
    }

    public function skip(RecurringOccurrence $occurrence): void
    {
        $this->recorder->atomically(fn (): bool => $this->lockWaiting($occurrence)
            ->update(['status' => RecurringOccurrenceStatus::Skipped]));
    }

    /**
     * Read again under a lock: another tab may have answered since.
     */
    private function lockWaiting(RecurringOccurrence $occurrence): RecurringOccurrence
    {
        $waiting = RecurringOccurrence::query()
            ->where('status', RecurringOccurrenceStatus::Waiting)
            ->lockForUpdate()
            ->find($occurrence->id);

        return $waiting ?? throw ValidationException::withMessages(['occurrence' => __('This one was already answered.')]);
    }

    /**
     * The account it fell due on or, once that takes no more transactions,
     * the one the series moved to, if it is in the same currency.
     */
    private function accountFor(RecurringOccurrence $waiting): Account
    {
        $former = $waiting->account;
        $current = $waiting->recurringTransaction->account;

        if ($former?->acceptsManualMovements() && ! $former->trashed()) {
            return $former;
        }

        if ($current?->acceptsManualMovements() && $current->currency_code === $former?->currency_code) {
            return $current;
        }

        throw ValidationException::withMessages(['occurrence' => __('This account no longer takes new transactions.')]);
    }

    /**
     * Make it the amount of the series and of the dates that wait after this
     * one, except where the user has edited the series since.
     */
    private function suggestFromNowOn(RecurringOccurrence $waiting, int $signedAmount): void
    {
        $series = $waiting->recurringTransaction;

        if ($this->hasLaterAnswer($series, $waiting)) {
            return;
        }

        if ($series->amount === $waiting->amount && $series->account_id === $waiting->account_id) {
            $series->update(['amount' => $signedAmount]);
        }

        $series->occurrences()
            ->where('status', RecurringOccurrenceStatus::Waiting)
            ->whereDate('due_on', '>', $waiting->due_on)
            ->where('amount', $waiting->amount)
            ->where('account_id', $waiting->account_id)
            ->update(['amount' => $signedAmount]);
    }

    private function hasLaterAnswer(RecurringTransaction $series, RecurringOccurrence $occurrence): bool
    {
        return $series->occurrences()
            ->where('status', RecurringOccurrenceStatus::Recorded)
            ->whereDate('due_on', '>', $occurrence->due_on)
            ->exists();
    }
}
