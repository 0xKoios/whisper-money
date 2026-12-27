<?php

namespace App\Services\Recurring;

use App\Enums\RecurringOccurrenceStatus;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\User;
use App\Services\ExchangeRateService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Relations\Relation;
use Illuminate\Support\Carbon;

/**
 * What the recurring panel shows for one month: what was recorded, what
 * waits for its amount and what is still to come, plus every series there is
 * to manage.
 *
 * @phpstan-type Entry array{id: string|null, seriesId: string, name: string, dueOn: string, amount: int, currencyCode: string, status: string, categoryName: string|null}
 * @phpstan-type Series array{id: string, name: string, notes: string|null, amount: int, currencyCode: string, accountId: string, categoryId: string|null, categoryName: string|null, frequency: string, nextDueOn: string|null, endsOn: string|null, installmentsTotal: int|null, nextInstallment: int|null, lastDueOn: string|null, askAmount: bool, paused: bool, pauseReason: string|null}
 */
class RecurringMonth
{
    public function __construct(private ExchangeRateService $exchangeRates) {}

    /**
     * @param  string  $month  `YYYY-MM`
     * @return array{month: string, today: string, currencyCode: string, totals: array{income: int|null, expenses: int|null}, entries: list<Entry>, waiting: list<Entry>, series: list<Series>, recordedTransactionIds: list<string>}
     */
    public function for(User $user, string $month): array
    {
        $today = $user->localToday()->toDateString();
        $series = $this->activeSeries($user);
        $entries = collect([...$this->happenedIn($user, $month), ...$this->plannedIn($series, $month, $today)])
            ->sortBy([['dueOn', 'asc'], ['name', 'asc']])
            ->values()
            ->all();

        return [
            'month' => $month,
            'today' => $today,
            'currencyCode' => $user->currency_code,
            'totals' => [
                'income' => $this->total(array_filter($entries, fn (array $entry): bool => $entry['amount'] > 0), $user, $today),
                'expenses' => $this->total(array_filter($entries, fn (array $entry): bool => $entry['amount'] < 0), $user, $today),
            ],
            'entries' => $entries,
            'waiting' => $this->waiting($user),
            'series' => $series->map($this->describe(...))->values()->all(),
            'recordedTransactionIds' => $this->occurrencesOf($user)->whereNotNull('transaction_id')->pluck('transaction_id')->all(),
        ];
    }

    /**
     * How many dates wait for the user to give their amount.
     */
    public function waitingCount(User $user): int
    {
        return $this->occurrencesOf($user)->where('status', RecurringOccurrenceStatus::Waiting)->count();
    }

    /**
     * The series still running or paused; one that is over has nothing left
     * to manage.
     *
     * @return Collection<int, RecurringTransaction>
     */
    private function activeSeries(User $user): Collection
    {
        return RecurringTransaction::query()
            ->where('user_id', $user->id)
            ->with('category')
            ->orderBy('name')
            ->get()
            ->filter(fn (RecurringTransaction $series): bool => $series->nextDueOn() !== null);
    }

    /**
     * Occurrences of the user's series, deleted ones included: their past
     * stays in the calendar.
     *
     * @return Builder<RecurringOccurrence>
     */
    private function occurrencesOf(User $user): Builder
    {
        return RecurringOccurrence::query()->whereIn(
            'recurring_transaction_id',
            RecurringTransaction::withTrashed()->where('user_id', $user->id)->select('id'),
        );
    }

    /**
     * @return list<Entry>
     */
    private function happenedIn(User $user, string $month): array
    {
        $start = Carbon::parse("{$month}-01");

        return $this->occurrencesOf($user)
            ->whereBetween('due_on', [$start->toDateString(), $start->endOfMonth()->toDateString()])
            ->whereIn('status', [RecurringOccurrenceStatus::Waiting, RecurringOccurrenceStatus::Recorded])
            ->with([
                'recurringTransaction',
                'account',
                'category',
                'transaction' => fn (Relation $transaction) => $transaction->withExists('splits')->with('category'),
            ])
            ->get()
            ->map($this->entryOf(...))
            ->filter()
            ->values()
            ->all();
    }

    /**
     * @return list<Entry>
     */
    private function waiting(User $user): array
    {
        return $this->occurrencesOf($user)
            ->where('status', RecurringOccurrenceStatus::Waiting)
            ->with(['recurringTransaction', 'account', 'category'])
            ->orderBy('due_on')
            ->get()
            ->map($this->waitingEntry(...))
            ->values()
            ->all();
    }

    /**
     * An occurrence as the calendar shows it, or null when the user deleted
     * its transaction. One that was split is trashed too, but still paid.
     *
     * @return Entry|null
     */
    private function entryOf(RecurringOccurrence $occurrence): ?array
    {
        if ($occurrence->status === RecurringOccurrenceStatus::Waiting) {
            return $this->waitingEntry($occurrence);
        }

        $transaction = $occurrence->transaction;

        if ($transaction === null || ($transaction->trashed() && ! $transaction->getAttribute('splits_exists'))) {
            return null;
        }

        return [
            'id' => $occurrence->id,
            'seriesId' => $occurrence->recurring_transaction_id,
            'name' => $transaction->description,
            'dueOn' => $occurrence->due_on->toDateString(),
            'amount' => $transaction->amount,
            'currencyCode' => $transaction->currency_code,
            'status' => RecurringOccurrenceStatus::Recorded->value,
            'categoryName' => $transaction->category?->name,
        ];
    }

    /**
     * @return Entry
     */
    private function waitingEntry(RecurringOccurrence $occurrence): array
    {
        return [
            'id' => $occurrence->id,
            'seriesId' => $occurrence->recurring_transaction_id,
            'name' => $occurrence->name,
            'dueOn' => $occurrence->due_on->toDateString(),
            'amount' => $occurrence->amount,
            'currencyCode' => $occurrence->account->currency_code ?? $occurrence->recurringTransaction->currency_code,
            'status' => RecurringOccurrenceStatus::Waiting->value,
            'categoryName' => $occurrence->category?->name,
        ];
    }

    /**
     * What the series will add in a month, worked out the way the recorder
     * will do it.
     *
     * @param  Collection<int, RecurringTransaction>  $series
     * @return list<Entry>
     */
    private function plannedIn(Collection $series, string $month, string $today): array
    {
        $handled = RecurringOccurrence::query()
            ->whereIn('recurring_transaction_id', $series->modelKeys())
            ->where('due_on', '>=', $today)
            ->get()
            ->mapWithKeys(fn (RecurringOccurrence $occurrence): array => [
                "{$occurrence->recurring_transaction_id}:{$occurrence->due_on->toDateString()}" => true,
            ]);
        $planned = [];

        foreach ($series->reject->isPaused() as $recurring) {
            $upcoming = $recurring->replicate();

            while (($dueOn = $upcoming->nextDueOn()) !== null && substr($dueOn, 0, 7) <= $month) {
                $upcoming->next_period++;

                if ($handled->has("{$recurring->id}:{$dueOn}")) {
                    continue;
                }

                if (str_starts_with($dueOn, $month)) {
                    $planned[] = $this->entry($recurring, $dueOn, $upcoming->next_installment);
                }

                if ($upcoming->next_installment !== null) {
                    $upcoming->next_installment++;
                }
            }
        }

        return $planned;
    }

    /**
     * @return Entry
     */
    private function entry(RecurringTransaction $series, string $dueOn, ?int $installment): array
    {
        return [
            'id' => null,
            'seriesId' => $series->id,
            'name' => $series->entryName($installment),
            'dueOn' => $dueOn,
            'amount' => $series->amount,
            'currencyCode' => $series->currency_code,
            'status' => 'upcoming',
            'categoryName' => $series->category?->name,
        ];
    }

    /**
     * The entries added up in the user's currency; null when one of them has
     * no rate to convert it with.
     *
     * @param  array<int, Entry>  $entries
     */
    private function total(array $entries, User $user, string $today): ?int
    {
        $total = 0;

        foreach ($entries as $entry) {
            $converted = $this->exchangeRates->convertOrNull(
                $entry['currencyCode'],
                $user->currency_code,
                $entry['amount'],
                min($entry['dueOn'], $today),
            );

            if ($converted === null) {
                return null;
            }

            $total += $converted;
        }

        return $total;
    }

    /**
     * @return Series
     */
    private function describe(RecurringTransaction $series): array
    {
        return [
            'id' => $series->id,
            'name' => $series->name,
            'notes' => $series->notes,
            'amount' => $series->amount,
            'currencyCode' => $series->currency_code,
            'accountId' => $series->account_id,
            'categoryId' => $series->category?->id,
            'categoryName' => $series->category?->name,
            'frequency' => $series->frequency->value,
            'nextDueOn' => $series->nextDueOn(),
            'endsOn' => $series->ends_on?->toDateString(),
            'installmentsTotal' => $series->installments_total,
            'nextInstallment' => $series->next_installment,
            'lastDueOn' => $series->installments_total === null ? null : $series->frequency->occurrence(
                $series->anchor_date->toDateString(),
                $series->next_period + $series->installments_total - $series->next_installment,
            ),
            'askAmount' => $series->ask_amount,
            'paused' => $series->isPaused(),
            'pauseReason' => $series->pause_reason,
        ];
    }
}
