<?php

use App\Enums\AccountType;
use App\Enums\ForecastFrequency;
use App\Enums\RecurringOccurrenceStatus;
use App\Models\Account;
use App\Models\BankingConnection;
use App\Models\Category;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;
use Inertia\Testing\AssertableInertia;

beforeEach(function () {
    $this->travelTo('2027-01-15 05:00:00');
    $this->user = User::factory()->onboarded()->create(['timezone' => 'Asia/Bangkok', 'currency_code' => 'THB']);
    $this->account = Account::factory()->create([
        'user_id' => $this->user->id,
        'type' => AccountType::CreditCard,
        'currency_code' => 'THB',
    ]);
    $this->actingAs($this->user);
    $this->payload = fn (array $changes = []): array => [
        'type' => 'expense',
        'name' => 'Netflix',
        'amount' => 41900,
        'account_id' => $this->account->id,
        'category_id' => null,
        'notes' => null,
        'frequency' => 'monthly',
        'next_due_on' => '2027-01-20',
        'ends' => 'never',
        'ends_on' => null,
        'installments_total' => null,
        'next_installment' => null,
        'ask_amount' => false,
        ...$changes,
    ];
    $this->create = fn (array $changes = []) => $this->postJson(route('recurring-transactions.store'), ($this->payload)($changes));
    $this->series = fn (array $attributes = []) => RecurringTransaction::factory()->for($this->user)
        ->create(['account_id' => $this->account->id, ...$attributes]);
});

it('gives the month', function () {
    ($this->create)()->assertCreated();

    $this->getJson(route('recurring-transactions.index', ['month' => '2027-01']))
        ->assertOk()
        ->assertJsonPath('month', '2027-01')
        ->assertJsonPath('entries.0.name', 'Netflix')
        ->assertJsonPath('entries.0.amount', -41900);
});

it('rejects a malformed or far away month', function (string $month) {
    $this->getJson(route('recurring-transactions.index', ['month' => $month]))->assertUnprocessable()->assertJsonValidationErrors('month');
})->with(['2027-13', 'x', '9999-12']);

it('creates a series and records it when it starts today', function () {
    ($this->create)(['next_due_on' => '2027-01-15'])->assertCreated();

    $series = RecurringTransaction::query()->sole();
    expect($series)
        ->amount->toBe(-41900)
        ->currency_code->toBe('THB')
        ->user_id->toBe($this->user->id)
        ->and(Transaction::query()->sole()->transaction_date->toDateString())->toBe('2027-01-15');
});

it('keeps income positive', function () {
    ($this->create)(['type' => 'income'])->assertCreated();

    expect(RecurringTransaction::query()->sole()->amount)->toBe(41900);
});

it('waits for the amount when it starts today and asks first', function () {
    ($this->create)(['next_due_on' => '2027-01-15', 'ask_amount' => true])->assertCreated();

    expect(Transaction::query()->count())->toBe(0)
        ->and(RecurringOccurrence::query()->sole()->status)->toBe(RecurringOccurrenceStatus::Waiting);
});

it('starts installments part way, adding none of the earlier ones', function () {
    ($this->create)([
        'next_due_on' => '2027-02-05',
        'ends' => 'installments',
        'installments_total' => 10,
        'next_installment' => 4,
        // Left over from the option chosen before.
        'ends_on' => '2027-03-01',
    ])->assertCreated();

    expect(RecurringTransaction::query()->sole())
        ->next_installment->toBe(4)
        ->installments_total->toBe(10)
        ->ends_on->toBeNull()
        ->and(RecurringOccurrence::query()->count())->toBe(0);
});

it('rejects', function (array $changes, string $field) {
    ($this->create)($changes)->assertUnprocessable()->assertJsonValidationErrors($field);

    expect(RecurringTransaction::query()->count())->toBe(0);
})->with([
    'a date before today' => [['next_due_on' => '2027-01-14'], 'next_due_on'],
    'no name' => [['name' => ''], 'name'],
    'a zero amount' => [['amount' => 0], 'amount'],
    'something that does not repeat' => [['frequency' => 'once'], 'frequency'],
    'installment 11 of 10' => [['ends' => 'installments', 'installments_total' => 10, 'next_installment' => 11], 'next_installment'],
    'installments without a total' => [['ends' => 'installments', 'next_installment' => 1], 'installments_total'],
    'an end before the first date' => [['ends' => 'on_date', 'ends_on' => '2027-01-19'], 'ends_on'],
    'an end date left out' => [['ends' => 'on_date'], 'ends_on'],
]);

it('rejects an account it cannot record in', function (Closure $account) {
    ($this->create)(['account_id' => $account($this->user)->id])->assertUnprocessable()->assertJsonValidationErrors('account_id');
})->with([
    'of another user' => [fn (User $user) => Account::factory()->create(['type' => AccountType::Checking])],
    'archived' => [fn (User $user) => Account::factory()->create(['user_id' => $user->id, 'type' => AccountType::Checking, 'archived_at' => now()])],
    'connected' => [fn (User $user) => Account::factory()->create([
        'user_id' => $user->id,
        'type' => AccountType::Checking,
        'banking_connection_id' => BankingConnection::factory()->create(['user_id' => $user->id])->id,
    ])],
    'investment' => [fn (User $user) => Account::factory()->create(['user_id' => $user->id, 'type' => AccountType::Investment])],
]);

it('rejects another user\'s category', function () {
    ($this->create)(['category_id' => Category::factory()->create()->id])->assertUnprocessable()->assertJsonValidationErrors('category_id');
});

it('leaves the past alone when edited', function () {
    ($this->create)(['next_due_on' => '2027-01-15']);
    $series = RecurringTransaction::query()->sole();

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)([
        'name' => 'Netflix Premium',
        'amount' => 49900,
        'next_due_on' => '2027-02-15',
    ]))->assertOk();
    $this->travelTo('2027-02-15 05:00:00');
    $this->artisan('recurring:record');

    expect(Transaction::query()->orderBy('transaction_date')->get(['description', 'amount'])->toArray())->toMatchArray([
        ['description' => 'Netflix', 'amount' => -41900],
        ['description' => 'Netflix Premium', 'amount' => -49900],
    ]);
});

it('keeps the 31st when the schedule is not touched', function () {
    $salary = ($this->series)(['anchor_date' => '2027-01-31', 'next_period' => 1]);

    $this->patchJson(route('recurring-transactions.update', $salary), ($this->payload)(['next_due_on' => '2027-02-28']))->assertOk();

    expect($salary->refresh())
        ->next_period->toBe(1)
        ->and($salary->anchor_date->toDateString())->toBe('2027-01-31');
});

it('starts a new anchor when the date or the frequency changes', function (array $changes) {
    $netflix = ($this->series)(['anchor_date' => '2026-12-20', 'next_period' => 1]);

    $this->patchJson(route('recurring-transactions.update', $netflix), ($this->payload)($changes))->assertOk();

    expect($netflix->refresh())
        ->next_period->toBe(0)
        ->and($netflix->anchor_date->toDateString())->toBe($changes['next_due_on']);
})->with([
    'date' => [['next_due_on' => '2027-01-25']],
    'frequency' => [['next_due_on' => '2027-01-20', 'frequency' => 'yearly']],
]);

it('saves a paused series whose next date has passed', function () {
    $gym = RecurringTransaction::factory()->for($this->user)->paused()->create(['anchor_date' => '2026-11-15', 'account_id' => $this->account->id]);

    $this->patchJson(route('recurring-transactions.update', $gym), ($this->payload)(['name' => 'Gym', 'next_due_on' => '2026-11-15']))->assertOk();

    expect($gym->refresh())->name->toBe('Gym')->and(Transaction::query()->count())->toBe(0);
});

it('pauses', function () {
    $netflix = ($this->series)(['anchor_date' => '2027-01-20']);

    $this->postJson(route('recurring-transactions.pause', $netflix))->assertNoContent();
    $this->travelTo('2027-01-25 05:00:00');
    $this->artisan('recurring:record');

    expect($netflix->refresh()->isPaused())->toBeTrue()
        ->and(Transaction::query()->count())->toBe(0);
});

it('resumes at the next date and keeps the installment number', function () {
    $phone = RecurringTransaction::factory()->for($this->user)->installments(total: 10, next: 4)->paused()->create([
        'account_id' => $this->account->id,
        'anchor_date' => '2026-11-20',
        'pause_reason' => 'account_unavailable',
    ]);

    $this->deleteJson(route('recurring-transactions.resume', $phone))->assertNoContent();

    expect($phone->refresh())
        ->paused_at->toBeNull()
        ->pause_reason->toBeNull()
        ->next_installment->toBe(4)
        ->and($phone->nextDueOn())->toBe('2027-01-20')
        ->and(Transaction::query()->count())->toBe(0);
});

it('records a date that is today when resumed', function () {
    $netflix = RecurringTransaction::factory()->for($this->user)->paused()->create(['account_id' => $this->account->id, 'anchor_date' => '2026-12-15']);

    $this->deleteJson(route('recurring-transactions.resume', $netflix))->assertNoContent();

    expect(Transaction::query()->sole()->transaction_date->toDateString())->toBe('2027-01-15');
});

it('does not resume on an account that takes no transactions', function () {
    $netflix = RecurringTransaction::factory()->for($this->user)->paused()->create(['account_id' => $this->account->id]);
    $this->account->delete();

    $this->deleteJson(route('recurring-transactions.resume', $netflix))->assertUnprocessable()->assertJsonValidationErrors('account_id');

    expect($netflix->refresh()->isPaused())->toBeTrue();
});

it('deletes the series and what waits, but no transaction', function () {
    $netflix = ($this->series)();
    $this->artisan('recurring:record');
    RecurringOccurrence::factory()->for($netflix)->waiting()->create(['due_on' => '2026-12-15']);

    $this->deleteJson(route('recurring-transactions.destroy', $netflix))->assertNoContent();

    expect(RecurringTransaction::query()->count())->toBe(0)
        ->and(RecurringOccurrence::query()->sole()->status)->toBe(RecurringOccurrenceStatus::Recorded)
        ->and(Transaction::query()->count())->toBe(1);
});

it('confirms the amount given', function () {
    $waiting = RecurringOccurrence::factory()->for(($this->series)())->waiting()->create();

    $response = $this->postJson(route('recurring-occurrences.confirm', $waiting), ['amount' => 43000])->assertOk();

    expect(Transaction::query()->sole())->amount->toBe(-43000)->id->toBe($response->json('transactionId'));
});

it('does not confirm without an amount', function (mixed $amount) {
    $waiting = RecurringOccurrence::factory()->for(($this->series)())->waiting()->create();

    $this->postJson(route('recurring-occurrences.confirm', $waiting), ['amount' => $amount])
        ->assertUnprocessable()->assertJsonValidationErrors('amount');

    expect($waiting->refresh()->status)->toBe(RecurringOccurrenceStatus::Waiting);
})->with([null, 0, -100, 'abc']);

it('skips, and then says it was already answered', function () {
    $waiting = RecurringOccurrence::factory()->for(($this->series)())->waiting()->create();

    $this->postJson(route('recurring-occurrences.skip', $waiting))->assertNoContent();
    $this->postJson(route('recurring-occurrences.confirm', $waiting), ['amount' => 100])
        ->assertUnprocessable()
        ->assertJsonPath('errors.occurrence.0', 'This one was already answered.');
});

it('is closed to other users', function () {
    $theirs = RecurringTransaction::factory()->create(['frequency' => ForecastFrequency::Monthly]);
    $waiting = RecurringOccurrence::factory()->for($theirs)->waiting()->create();

    $this->patchJson(route('recurring-transactions.update', $theirs), ($this->payload)())->assertForbidden();
    $this->deleteJson(route('recurring-transactions.destroy', $theirs))->assertForbidden();
    $this->postJson(route('recurring-transactions.pause', $theirs))->assertForbidden();
    $this->deleteJson(route('recurring-transactions.resume', $theirs))->assertForbidden();
    $this->postJson(route('recurring-occurrences.confirm', $waiting), ['amount' => 100])->assertForbidden();
    $this->postJson(route('recurring-occurrences.skip', $waiting))->assertForbidden();
});

it('shares how many wait', function () {
    $chatGpt = ($this->series)();
    RecurringOccurrence::factory()->for($chatGpt)->waiting()->create(['due_on' => '2026-12-12']);
    RecurringOccurrence::factory()->for($chatGpt)->waiting()->create(['due_on' => '2027-01-12']);
    RecurringOccurrence::factory()->for($chatGpt)->skipped()->create(['due_on' => '2026-11-12']);

    $this->get(route('transactions.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('recurringWaitingCount', 2));
    $this->actingAs(User::factory()->onboarded()->create())->get(route('transactions.index'))
        ->assertInertia(fn (AssertableInertia $page) => $page->where('recurringWaitingCount', 0));
});

/** What the form sends back for a series it loaded when it was at `$next`. */
function loadedAt(string $next, ?int $installment = null, array $changes = []): array
{
    return [
        'next_due_on' => $next,
        'loaded_next_due_on' => $next,
        'next_installment' => $installment,
        'loaded_next_installment' => $installment,
        ...$changes,
    ];
}

it('does not repeat an installment recorded since the form was opened', function () {
    $series = ($this->series)(['name' => 'iPhone', 'anchor_date' => '2027-01-15', 'installments_total' => 5, 'next_installment' => 4]);
    $this->artisan('recurring:record');

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-01-15', 4, [
        'name' => 'iPhone', 'notes' => 'New note', 'ends' => 'installments', 'installments_total' => 5,
    ])))->assertOk();
    $this->travelTo('2027-06-01 05:00:00');
    $this->artisan('recurring:record');

    expect($series->refresh()->notes)->toBe('New note')
        ->and(Transaction::query()->orderBy('transaction_date')->pluck('description')->all())->toBe(['iPhone (4/5)', 'iPhone (5/5)']);
});

it('keeps the 31st when saved from a form opened before the last payment', function () {
    $this->travelTo('2027-02-28 05:00:00');
    $series = ($this->series)(['anchor_date' => '2027-01-31', 'next_period' => 1]);
    $this->artisan('recurring:record');

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-02-28')))->assertOk();

    expect($series->refresh()->nextDueOn())->toBe('2027-03-31');
});

it('still takes a new date from a form opened before the last payment', function () {
    $series = ($this->series)(['anchor_date' => '2027-01-15', 'installments_total' => 5, 'next_installment' => 4]);
    $this->artisan('recurring:record');

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-01-15', 4, [
        'next_due_on' => '2027-02-20', 'ends' => 'installments', 'installments_total' => 5,
    ])))->assertOk();

    expect($series->refresh()->nextDueOn())->toBe('2027-02-20')
        ->and($series->next_installment)->toBe(5);
});

it('first records, as it was, what fell due while the computer was off', function (Closure $request) {
    $series = ($this->series)(['anchor_date' => '2027-01-12']);

    $request->call($this, $series)->assertSuccessful();

    expect(Transaction::query()->sole())
        ->amount->toBe(-41900)
        ->transaction_date->toDateString()->toBe('2027-01-12');
})->with([
    'pause' => [fn (RecurringTransaction $series) => $this->postJson(route('recurring-transactions.pause', $series))],
    'delete' => [fn (RecurringTransaction $series) => $this->deleteJson(route('recurring-transactions.destroy', $series))],
    'new amount' => [fn (RecurringTransaction $series) => $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-01-12', null, ['amount' => 99900])))],
    'new date' => [fn (RecurringTransaction $series) => $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(['next_due_on' => '2027-02-20', 'loaded_next_due_on' => '2027-01-12']))],
    'resume, from a tab where it was still paused' => [fn (RecurringTransaction $series) => $this->deleteJson(route('recurring-transactions.resume', $series))],
]);

it('records what fell due in the new account when the old one is gone', function () {
    $series = ($this->series)(['anchor_date' => '2027-01-12']);
    $new = Account::factory()->create(['user_id' => $this->user->id, 'type' => AccountType::Checking, 'currency_code' => 'THB']);
    $this->account->delete();

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-01-12', null, ['account_id' => $new->id])))->assertOk();

    expect(Transaction::query()->sole()->account_id)->toBe($new->id)
        ->and($series->refresh()->isPaused())->toBeFalse();
});

it('leaves a waiting date as it was when the series is edited', function () {
    $series = ($this->series)(['name' => 'ChatGPT', 'amount' => -70000, 'ask_amount' => true, 'anchor_date' => '2027-01-15']);
    $this->artisan('recurring:record');
    $dollars = Account::factory()->create(['user_id' => $this->user->id, 'type' => AccountType::CreditCard, 'currency_code' => 'USD']);

    $this->patchJson(route('recurring-transactions.update', $series), ($this->payload)(loadedAt('2027-02-15', null, [
        'type' => 'income', 'name' => 'Refund', 'amount' => 2000, 'account_id' => $dollars->id, 'ask_amount' => true,
    ])))->assertOk();
    $this->getJson(route('recurring-transactions.index', ['month' => '2027-01']))
        ->assertJsonPath('waiting.0.name', 'ChatGPT')
        ->assertJsonPath('waiting.0.amount', -70000)
        ->assertJsonPath('waiting.0.currencyCode', 'THB');
    $this->postJson(route('recurring-occurrences.confirm', RecurringOccurrence::query()->sole()), ['amount' => 71250])->assertOk();

    expect(Transaction::query()->sole())
        ->description->toBe('ChatGPT')
        ->amount->toBe(-71250)
        ->currency_code->toBe('THB')
        ->account_id->toBe($this->account->id)
        ->and($series->refresh()->amount)->toBe(2000);
});

it('confirms in the account the series moved to when the old one is gone', function () {
    $series = ($this->series)(['ask_amount' => true, 'anchor_date' => '2027-01-15']);
    $this->artisan('recurring:record');
    $new = Account::factory()->create(['user_id' => $this->user->id, 'type' => AccountType::Checking, 'currency_code' => 'THB']);
    $series->update(['account_id' => $new->id]);
    $this->account->delete();

    $this->postJson(route('recurring-occurrences.confirm', RecurringOccurrence::query()->sole()), ['amount' => 41900])->assertOk();

    expect(Transaction::query()->sole()->account_id)->toBe($new->id);
});

it('suggests the amount just confirmed for the dates that wait after it', function () {
    $series = ($this->series)(['ask_amount' => true, 'anchor_date' => '2026-12-15']);
    $this->artisan('recurring:record');

    $this->postJson(route('recurring-occurrences.confirm', $series->occurrences()->orderBy('due_on')->first()), ['amount' => 50000])->assertOk();

    $this->getJson(route('recurring-transactions.index', ['month' => '2027-01']))->assertJsonPath('waiting.0.amount', -50000);
});

it('tells the page the user\'s own day', function () {
    $this->travelTo('2027-01-31 18:00:00');

    $this->get(route('transactions.index'))->assertInertia(fn (AssertableInertia $page) => $page->where('today', '2027-02-01'));
});
