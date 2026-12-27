<?php

use App\Enums\ForecastFrequency;
use App\Enums\RecurringOccurrenceStatus;
use App\Models\Category;
use App\Models\ExchangeRate;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Recurring\RecurringMonth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

beforeEach(function () {
    $this->travelTo('2027-01-15 05:00:00');
    $this->user = User::factory()->create(['timezone' => 'Asia/Bangkok', 'currency_code' => 'THB']);
    $this->series = fn (array $attributes = []) => RecurringTransaction::factory()->for($this->user)->create($attributes);
    $this->month = fn (string $month): array => app(RecurringMonth::class)->for($this->user, $month);
    $this->listed = fn (string $month): array => array_map(
        fn (array $entry): array => [$entry['name'], $entry['dueOn'], $entry['amount'], $entry['status']],
        ($this->month)($month)['entries'],
    );
    $this->phone = fn (): RecurringTransaction => RecurringTransaction::factory()->for($this->user)
        ->installments(total: 10, next: 5)
        ->create(['name' => 'ผ่อน iPhone', 'amount' => -300000, 'anchor_date' => '2027-02-05']);
});

it('plans a future month', function () {
    ($this->phone)();
    ($this->series)(['name' => 'เงินเดือน', 'amount' => 3000000, 'anchor_date' => '2027-01-31']);

    expect(($this->listed)('2027-02'))->toBe([
        ['ผ่อน iPhone (5/10)', '2027-02-05', -300000, 'upcoming'],
        ['เงินเดือน', '2027-02-28', 3000000, 'upcoming'],
    ])->and(($this->month)('2027-02'))
        ->month->toBe('2027-02')
        ->today->toBe('2027-01-15')
        ->currencyCode->toBe('THB')
        ->totals->toBe(['income' => 3000000, 'expenses' => -300000]);
});

it('ends installments on their last month', function () {
    ($this->phone)();

    expect(($this->listed)('2027-07'))->toBe([['ผ่อน iPhone (10/10)', '2027-07-05', -300000, 'upcoming']])
        ->and(($this->listed)('2027-08'))->toBe([])
        ->and(($this->month)('2027-01')['series'][0])
        ->lastDueOn->toBe('2027-07-05')
        ->installmentsTotal->toBe(10)
        ->nextInstallment->toBe(5);
});

it('lists every weekly date', function () {
    ($this->series)(['frequency' => ForecastFrequency::Weekly, 'anchor_date' => '2027-01-18']);

    expect(array_column(($this->listed)('2027-01'), 1))->toBe(['2027-01-18', '2027-01-25']);
});

it('counts a yearly charge only in its month', function () {
    ($this->series)(['amount' => -950000, 'frequency' => ForecastFrequency::Yearly, 'anchor_date' => '2027-01-28']);

    expect(($this->month)('2027-01')['totals']['expenses'])->toBe(-950000)
        ->and(($this->month)('2027-02')['totals']['expenses'])->toBe(0);
});

it('counts waiting dates in the totals but not skipped ones', function () {
    $chatGpt = ($this->series)(['name' => 'ChatGPT', 'amount' => -70000, 'next_period' => 1]);
    RecurringOccurrence::factory()->for($chatGpt)->waiting()->create(['due_on' => '2027-01-12']);
    RecurringOccurrence::factory()->for($chatGpt)->skipped()->create(['due_on' => '2027-01-13']);

    expect(($this->listed)('2027-01'))->toBe([['ChatGPT', '2027-01-12', -70000, 'waiting']])
        ->and(($this->month)('2027-01')['totals']['expenses'])->toBe(-70000);
});

it('lists what waits in every month, oldest first', function () {
    $chatGpt = ($this->series)(['next_period' => 1]);
    RecurringOccurrence::factory()->for($chatGpt)->waiting()->create(['due_on' => '2027-01-12']);
    RecurringOccurrence::factory()->for($chatGpt)->waiting()->create(['due_on' => '2026-12-12']);

    expect(array_column(($this->month)('2027-05')['waiting'], 'dueOn'))->toBe(['2026-12-12', '2027-01-12']);
});

it('reads a recorded amount from its transaction', function () {
    ($this->series)();
    $this->artisan('recurring:record');
    $transaction = Transaction::query()->sole();

    $transaction->update(['amount' => -50000]);
    expect(($this->listed)('2027-01'))->toBe([['Netflix', '2027-01-15', -50000, 'recorded']])
        ->and(($this->month)('2027-01')['recordedTransactionIds'])->toBe([$transaction->id]);

    $transaction->delete();
    expect(($this->listed)('2027-01'))->toBe([]);
});

it('keeps a payment that was split', function () {
    ($this->series)();
    $this->artisan('recurring:record');
    $original = Transaction::query()->sole();
    Transaction::factory()->count(2)->create([
        'user_id' => $this->user->id,
        'account_id' => $original->account_id,
        'split_parent_id' => $original->id,
    ]);
    $original->delete();

    expect(($this->listed)('2027-01'))->toBe([['Netflix', '2027-01-15', -41900, 'recorded']]);
});

it('keeps the history of a deleted series', function () {
    $netflix = ($this->series)();
    $this->artisan('recurring:record');
    $netflix->delete();

    expect(($this->listed)('2027-01'))->toBe([['Netflix', '2027-01-15', -41900, 'recorded']])
        ->and(($this->month)('2027-01')['series'])->toBe([])
        ->and(($this->listed)('2027-02'))->toBe([]);
});

it('shows a paused series without planning it', function () {
    RecurringTransaction::factory()->for($this->user)->paused()->create(['pause_reason' => 'account_unavailable']);

    expect(($this->month)('2027-02'))
        ->entries->toBe([])
        ->series->{0}->paused->toBeTrue()
        ->series->{0}->pauseReason->toBe('account_unavailable');
});

it('leaves a finished series out', function () {
    RecurringTransaction::factory()->for($this->user)->installments(total: 10, next: 11)->create();

    expect(($this->month)('2027-01')['series'])->toBe([]);
});

it('does not plan a date that was already handled', function () {
    $netflix = ($this->series)();
    RecurringOccurrence::factory()->for($netflix)->skipped()->create(['due_on' => '2027-01-15']);

    expect(($this->listed)('2027-01'))->toBe([]);
});

it('plans exactly what is later recorded', function () {
    ($this->series)(['name' => 'Gym', 'frequency' => ForecastFrequency::Weekly, 'anchor_date' => '2027-01-18']);
    ($this->series)(['name' => 'Salary', 'amount' => 3000000, 'anchor_date' => '2027-01-31']);
    ($this->series)(['name' => 'Insurance', 'frequency' => ForecastFrequency::Yearly, 'anchor_date' => '2027-03-20']);
    ($this->phone)();
    $withoutStatus = fn (): array => array_map(fn (array $entry): array => array_slice($entry, 0, 3), ($this->listed)('2027-03'));
    $planned = $withoutStatus();

    $this->travelTo('2027-03-31 05:00:00');
    $this->artisan('recurring:record')->assertSuccessful();

    expect($planned)->toHaveCount(8)
        ->and($withoutStatus())->toBe($planned)
        ->and(array_unique(array_column(($this->listed)('2027-03'), 3)))->toBe([RecurringOccurrenceStatus::Recorded->value]);
});

it('converts the totals to the user\'s currency', function () {
    ExchangeRate::factory()->create(['base_currency' => 'thb', 'date' => '2027-01-15', 'rates' => ['usd' => 0.025]]);
    ($this->series)(['amount' => -2000, 'currency_code' => 'USD', 'anchor_date' => '2027-01-20']);

    expect(($this->month)('2027-01')['totals']['expenses'])->toBe(-80000);
});

it('gives no total when a rate is missing', function () {
    Http::fake(['*' => Http::response([], 404)]);
    ($this->series)(['amount' => -2000, 'currency_code' => 'USD', 'anchor_date' => '2027-01-20']);

    expect(($this->month)('2027-01')['totals'])->toBe(['income' => 0, 'expenses' => null]);
});

it('says the category of each entry', function () {
    $category = Category::factory()->create(['user_id' => $this->user->id, 'name' => 'Insurance']);
    ($this->series)(['category_id' => $category->id, 'anchor_date' => '2027-01-20']);

    expect(($this->month)('2027-01')['entries'][0]['categoryName'])->toBe('Insurance');
});

it('never shows another user\'s series', function () {
    $other = RecurringTransaction::factory()->create();
    RecurringOccurrence::factory()->for($other)->waiting()->create();

    expect(($this->month)('2027-01'))->entries->toBe([])->waiting->toBe([])->series->toBe([]);
});

it('asks no more queries for more series', function () {
    $queries = function (): int {
        DB::flushQueryLog();
        DB::enableQueryLog();
        ($this->month)('2027-01');

        return count(DB::getQueryLog());
    };
    $category = Category::factory()->create(['user_id' => $this->user->id]);
    ($this->series)(['category_id' => $category->id]);
    $this->artisan('recurring:record');
    $one = $queries();

    RecurringTransaction::factory()->for($this->user)->count(9)->create(['category_id' => $category->id]);
    $this->artisan('recurring:record');

    expect($queries())->toBe($one);
});
