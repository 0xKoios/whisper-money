<?php

namespace App\Services\Recurring;

use App\Enums\RecurringOccurrenceStatus;
use App\Events\TransactionCreated;
use App\Models\Account;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Services\Transactions\TransactionWriter;
use Closure;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;

/**
 * Turns the due dates of a recurring transaction into transactions, or into
 * dates waiting for their amount. Safe to run any number of times: a date is
 * handled once, whatever became of its transaction since.
 */
class RecurringRecorder
{
    private const ACCOUNT_UNAVAILABLE = 'account_unavailable';

    public function __construct(private TransactionWriter $writer) {}

    /**
     * Handle every date due up to the owner's today, oldest first, each in
     * its own database transaction.
     *
     * @return int how many dates were handled
     */
    public function recordDue(RecurringTransaction $series): int
    {
        $handled = 0;

        while ($this->atomically(fn (): bool => $this->recordNext($series->id))) {
            $handled++;
        }

        return $handled;
    }

    /**
     * Write the transaction of one due date and mark it recorded. The caller
     * holds the database transaction and has checked the account.
     */
    public function writeTransaction(RecurringOccurrence $occurrence, Account $account, int $amount): Transaction
    {
        $user = $occurrence->recurringTransaction->user;
        $written = $this->writer->create(
            $user,
            $account->space ?? $user->activeSpace(),
            $account,
            [
                'description' => $occurrence->name,
                'amount' => $amount,
                'transaction_date' => $occurrence->due_on->toDateString(),
                // Null when the category was deleted since.
                'category_id' => $occurrence->category?->id,
                'notes' => $occurrence->notes,
            ],
            labelIds: [],
            updateBalance: true,
        );

        $occurrence->update([
            'status' => RecurringOccurrenceStatus::Recorded,
            'transaction_id' => $written->transaction->id,
        ]);

        return $written->transaction;
    }

    /**
     * Run in a database transaction, telling the budgets, rules and AI about
     * a new transaction only once it is really there.
     *
     * @template TResult
     *
     * @param  Closure(): TResult  $callback
     * @return TResult
     */
    public function atomically(Closure $callback): mixed
    {
        return Event::defer(fn (): mixed => DB::transaction($callback), [TransactionCreated::class]);
    }

    /**
     * Handle the next date if it is due.
     *
     * @return bool whether there was one to handle
     */
    private function recordNext(string $seriesId): bool
    {
        $series = RecurringTransaction::query()->lockForUpdate()->find($seriesId);

        if ($series === null || $series->isPaused()) {
            return false;
        }

        $dueOn = $series->nextDueOn();

        if ($dueOn === null || $dueOn > $series->user->localToday()->toDateString()) {
            return false;
        }

        if (! $series->account?->acceptsManualMovements()) {
            $series->update(['paused_at' => now(), 'pause_reason' => self::ACCOUNT_UNAVAILABLE]);

            return false;
        }

        if ($series->occurrences()->whereDate('due_on', $dueOn)->exists()) {
            $series->increment('next_period');

            return true;
        }

        $occurrence = $series->occurrences()->create([
            'due_on' => $dueOn,
            'installment' => $series->next_installment,
            'name' => $series->entryName($series->next_installment),
            'amount' => $series->amount,
            'account_id' => $series->account_id,
            'category_id' => $series->category_id,
            'notes' => $series->notes,
            'status' => RecurringOccurrenceStatus::Waiting,
        ]);

        if (! $series->ask_amount) {
            $this->writeTransaction($occurrence, $series->account, $series->amount);
        }

        $series->update([
            'next_period' => $series->next_period + 1,
            'next_installment' => $series->next_installment === null ? null : $series->next_installment + 1,
        ]);

        return true;
    }
}
