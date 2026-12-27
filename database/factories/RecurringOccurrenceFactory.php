<?php

namespace Database\Factories;

use App\Enums\RecurringOccurrenceStatus;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<RecurringOccurrence>
 */
class RecurringOccurrenceFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $series = fn (array $attributes): RecurringTransaction => RecurringTransaction::query()
            ->findOrFail($attributes['recurring_transaction_id']);

        return [
            'recurring_transaction_id' => RecurringTransaction::factory(),
            'due_on' => '2027-01-15',
            'name' => fn (array $attributes): string => $series($attributes)->name,
            'amount' => fn (array $attributes): int => $series($attributes)->amount,
            'account_id' => fn (array $attributes): string => $series($attributes)->account_id,
            'category_id' => fn (array $attributes): ?string => $series($attributes)->category_id,
            'status' => RecurringOccurrenceStatus::Recorded,
        ];
    }

    public function waiting(): static
    {
        return $this->state(['status' => RecurringOccurrenceStatus::Waiting]);
    }

    public function skipped(): static
    {
        return $this->state(['status' => RecurringOccurrenceStatus::Skipped]);
    }
}
