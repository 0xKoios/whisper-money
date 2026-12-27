<?php

namespace App\Services\Recurring;

use App\Enums\RecurringOccurrenceStatus;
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
     * Record it on its due date. The amount is kept for the next time, unless
     * a later date was already answered.
     *
     * @param  int  $amount  in minor units, positive: the series says which way the money goes
     */
    public function confirm(RecurringOccurrence $occurrence, int $amount): Transaction
    {
        return $this->recorder->atomically(function () use ($occurrence, $amount): Transaction {
            $waiting = $this->lockWaiting($occurrence);
            $series = $waiting->recurringTransaction;

            if (! $series->account?->acceptsManualMovements()) {
                throw ValidationException::withMessages(['occurrence' => __('This account no longer takes new transactions.')]);
            }

            $signedAmount = $series->amount < 0 ? -$amount : $amount;

            if (! $this->hasLaterAnswer($series, $waiting)) {
                $series->update(['amount' => $signedAmount]);
            }

            return $this->recorder->writeTransaction($series, $waiting, $signedAmount);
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

    private function hasLaterAnswer(RecurringTransaction $series, RecurringOccurrence $occurrence): bool
    {
        return $series->occurrences()
            ->where('status', RecurringOccurrenceStatus::Recorded)
            ->whereDate('due_on', '>', $occurrence->due_on)
            ->exists();
    }
}
