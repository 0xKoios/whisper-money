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
        return [
            'recurring_transaction_id' => RecurringTransaction::factory(),
            'due_on' => '2027-01-15',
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
