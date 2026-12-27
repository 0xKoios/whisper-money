<?php

use App\Enums\AccountType;
use App\Enums\ForecastFrequency;
use App\Enums\RecurringOccurrenceStatus;
use App\Enums\TransactionSource;
use App\Events\TransactionCreated;
use App\Models\Account;
use App\Models\BankingConnection;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Recurring\RecurringRecorder;
use Illuminate\Console\Scheduling\Event as ScheduledEvent;
use Illuminate\Console\Scheduling\Schedule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Exceptions;

beforeEach(function () {
    // Noon on the 15th in Bangkok.
    $this->travelTo('2027-01-15 05:00:00');
    $this->user = User::factory()->create(['timezone' => 'Asia/Bangkok']);
    $this->record = fn () => $this->artisan('recurring:record')->assertSuccessful();
    $this->dates = fn (): array => Transaction::query()->orderBy('transaction_date')->get()
        ->map(fn (Transaction $transaction): string => $transaction->transaction_date->toDateString())->all();
});

it('records a fixed amount on its day', function () {
    $category = Category::factory()->create(['user_id' => $this->user->id]);
    $netflix = RecurringTransaction::factory()->for($this->user)->create([
        'category_id' => $category->id,
        'notes' => 'Family plan',
    ]);

    ($this->record)();

    $transaction = Transaction::query()->sole();
    $occurrence = $netflix->occurrences()->sole();

    expect($transaction)
        ->description->toBe('Netflix')
        ->amount->toBe(-41900)
        ->currency_code->toBe('THB')
        ->account_id->toBe($netflix->account_id)
        ->category_id->toBe($category->id)
        ->notes->toBe('Family plan')
        ->source->toBe(TransactionSource::ManuallyCreated)
        ->and($transaction->transaction_date->toDateString())->toBe('2027-01-15')
        ->and($occurrence->status)->toBe(RecurringOccurrenceStatus::Recorded)
        ->and($occurrence->transaction_id)->toBe($transaction->id)
        ->and($netflix->refresh()->nextDueOn())->toBe('2027-02-15');
});

it('does nothing before the day', function () {
    RecurringTransaction::factory()->for($this->user)->create(['anchor_date' => '2027-01-16']);

    ($this->record)();

    expect(Transaction::query()->count())->toBe(0)
        ->and(RecurringOccurrence::query()->count())->toBe(0);
});

it('goes by the owner\'s day, not the server\'s', function () {
    $this->travelTo('2027-01-15 18:00:00');
    RecurringTransaction::factory()->for($this->user)->create(['anchor_date' => '2027-01-16']);

    ($this->record)();

    expect(($this->dates)())->toBe(['2027-01-16']);
});

it('is safe to run again', function () {
    RecurringTransaction::factory()->for($this->user)->create();

    ($this->record)();
    ($this->record)();

    expect(Transaction::query()->count())->toBe(1);
});

it('catches up every date missed', function () {
    RecurringTransaction::factory()->for($this->user)->create(['anchor_date' => '2026-11-15']);

    ($this->record)();

    expect(($this->dates)())->toBe(['2026-11-15', '2026-12-15', '2027-01-15']);
});

it('catches up months of weekly dates in one run', function () {
    RecurringTransaction::factory()->for($this->user)->create([
        'anchor_date' => '2026-01-16',
        'frequency' => ForecastFrequency::Weekly,
    ]);

    ($this->record)();

    expect(Transaction::query()->count())->toBe(53);
});

it('asks instead of recording', function () {
    $chatGpt = RecurringTransaction::factory()->for($this->user)->asksAmount()->create(['anchor_date' => '2027-01-12']);

    ($this->record)();

    expect(Transaction::query()->count())->toBe(0)
        ->and($chatGpt->occurrences()->sole()->status)->toBe(RecurringOccurrenceStatus::Waiting)
        ->and($chatGpt->account->balances()->count())->toBe(0)
        ->and($chatGpt->refresh()->nextDueOn())->toBe('2027-02-12');
});

it('numbers installments and stops after the last', function () {
    $phone = RecurringTransaction::factory()->for($this->user)->installments(total: 10, next: 9)->create([
        'name' => 'ผ่อน iPhone',
        'anchor_date' => '2026-11-05',
    ]);

    ($this->record)();

    expect(Transaction::query()->orderBy('transaction_date')->pluck('description')->all())
        ->toBe(['ผ่อน iPhone (9/10)', 'ผ่อน iPhone (10/10)'])
        ->and($phone->refresh()->nextDueOn())->toBeNull();
});

it('leaves paused and deleted series alone', function () {
    RecurringTransaction::factory()->for($this->user)->paused()->create();
    RecurringTransaction::factory()->for($this->user)->create()->delete();

    ($this->record)();

    expect(Transaction::query()->count())->toBe(0);
});

it('does not bring back a transaction the user deleted', function () {
    RecurringTransaction::factory()->for($this->user)->create();
    ($this->record)();
    Transaction::query()->sole()->delete();

    ($this->record)();

    expect(Transaction::query()->count())->toBe(0);
});

it('does not duplicate a date after the timezone moves west', function () {
    $netflix = RecurringTransaction::factory()->for($this->user)->create();
    ($this->record)();
    $this->user->update(['timezone' => 'America/Los_Angeles']);
    $netflix->refresh()->update(['anchor_date' => '2027-01-15', 'next_period' => 0]);
    $this->travelTo('2027-01-16 20:00:00');

    ($this->record)();

    expect(Transaction::query()->count())->toBe(1)
        ->and($netflix->refresh()->next_period)->toBe(1);
});

it('does not use up an installment on a date already handled', function () {
    $phone = RecurringTransaction::factory()->for($this->user)->installments(total: 10, next: 4)->create();
    RecurringOccurrence::factory()->for($phone)->create(['due_on' => '2027-01-15']);

    ($this->record)();

    expect($phone->refresh())
        ->next_installment->toBe(4)
        ->next_period->toBe(1)
        ->and(Transaction::query()->count())->toBe(0);
});

it('pauses when the account can no longer take transactions', function (Closure $breakAccount) {
    $netflix = RecurringTransaction::factory()->for($this->user)->create();
    $breakAccount($netflix->account);

    ($this->record)();

    expect($netflix->refresh())
        ->pause_reason->toBe(RecurringRecorder::ACCOUNT_UNAVAILABLE)
        ->paused_at->not->toBeNull()
        ->next_period->toBe(0)
        ->and(Transaction::query()->count())->toBe(0);
})->with([
    'deleted' => [fn (Account $account) => $account->delete()],
    'archived' => [fn (Account $account) => $account->forceFill(['archived_at' => now()])->save()],
    'connected' => [fn (Account $account) => $account->forceFill([
        'banking_connection_id' => BankingConnection::factory()->create(['user_id' => $account->user_id])->id,
    ])->save()],
]);

it('records without a category once it was deleted', function () {
    $category = Category::factory()->create(['user_id' => $this->user->id]);
    RecurringTransaction::factory()->for($this->user)->create(['category_id' => $category->id]);
    $category->delete();

    ($this->record)();

    expect(Transaction::query()->sole()->category_id)->toBeNull();
});

it('moves the balance of an account that keeps one', function () {
    $account = Account::factory()->create([
        'user_id' => $this->user->id,
        'type' => AccountType::Checking,
        'currency_code' => 'THB',
    ]);
    $account->balances()->create(['balance_date' => '2027-01-01', 'balance' => 100000]);
    RecurringTransaction::factory()->for($this->user)->create(['account_id' => $account->id]);

    ($this->record)();

    expect($account->balances()->orderByDesc('balance_date')->first()->balance)->toBe(58100);
});

it('goes on to the next series when one fails', function () {
    Exceptions::fake();
    $broken = RecurringTransaction::factory()->for($this->user)->create(['name' => 'Broken']);
    RecurringTransaction::factory()->for($this->user)->create(['name' => 'Spotify']);
    Transaction::creating(function (Transaction $transaction): void {
        throw_if($transaction->description === 'Broken', new RuntimeException('Broken on purpose'));
    });

    ($this->record)();

    expect(Transaction::query()->pluck('description')->all())->toBe(['Spotify'])
        ->and($broken->occurrences()->count())->toBe(0)
        ->and($broken->refresh()->next_period)->toBe(0);
    Exceptions::assertReported(RuntimeException::class);
});

it('announces the transaction only after the commit', function () {
    RecurringTransaction::factory()->for($this->user)->create();
    $levelOutside = DB::transactionLevel();
    $levels = [];
    Event::listen(TransactionCreated::class, function () use (&$levels): void {
        $levels[] = DB::transactionLevel();
    });

    ($this->record)();

    expect($levels)->toBe([$levelOutside]);
});

it('is scheduled hourly with a lock that expires within the hour', function () {
    $events = collect(app(Schedule::class)->events())
        ->filter(fn (ScheduledEvent $event): bool => str_contains((string) $event->command, 'recurring:record'));

    expect($events)->toHaveCount(1)
        ->and($events->first()->expression)->toBe('0 * * * *')
        ->and($events->first()->withoutOverlapping)->toBeTrue()
        ->and($events->first()->expiresAt)->toBe(60);
});
