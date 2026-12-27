<?php

namespace Database\Factories;

use App\Enums\AccountType;
use App\Enums\ForecastFrequency;
use App\Models\Account;
use App\Models\RecurringTransaction;
use App\Models\User;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<RecurringTransaction>
 */
class RecurringTransactionFactory extends Factory
{
    /**
     * Define the model's default state.
     *
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        return [
            'user_id' => User::factory(),
            'account_id' => fn (array $attributes) => Account::factory()->state([
                'user_id' => $attributes['user_id'],
                'type' => AccountType::Checking,
                'currency_code' => 'THB',
            ]),
            'name' => 'Netflix',
            'amount' => -41900,
            'currency_code' => 'THB',
            'frequency' => ForecastFrequency::Monthly,
            'anchor_date' => '2027-01-15',
        ];
    }

    /**
     * The amount changes, so each due date waits for the user to give it.
     */
    public function asksAmount(): static
    {
        return $this->state(['ask_amount' => true]);
    }

    public function installments(int $total, int $next): static
    {
        return $this->state(['installments_total' => $total, 'next_installment' => $next]);
    }

    public function paused(): static
    {
        return $this->state(['paused_at' => now()]);
    }
}
