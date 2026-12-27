<?php

use App\Enums\RecurringOccurrenceStatus;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;
use App\Services\Recurring\RecurringAnswers;
use Illuminate\Validation\ValidationException;

beforeEach(function () {
    $this->travelTo('2027-01-15 05:00:00');
    $this->user = User::factory()->create(['timezone' => 'Asia/Bangkok']);
    $this->chatGpt = RecurringTransaction::factory()->for($this->user)->asksAmount()->create([
        'name' => 'ChatGPT',
        'amount' => -70000,
        'anchor_date' => '2026-12-12',
        'next_period' => 2,
    ]);
    $this->waitingOn = fn (string $date, ?RecurringTransaction $series = null): RecurringOccurrence => RecurringOccurrence::factory()
        ->for($series ?? $this->chatGpt)->waiting()->create(['due_on' => $date]);
    $this->answers = app(RecurringAnswers::class);
});

it('confirms on the due date, not today', function () {
    $account = $this->chatGpt->account;
    $account->balances()->create(['balance_date' => '2026-12-01', 'balance' => 100000]);
    $account->balances()->create(['balance_date' => '2027-01-01', 'balance' => 90000]);
    $december = ($this->waitingOn)('2026-12-12');

    $transaction = $this->answers->confirm($december, 71250);

    expect($transaction->amount)->toBe(-71250)
        ->and($transaction->description)->toBe('ChatGPT')
        ->and($transaction->transaction_date->toDateString())->toBe('2026-12-12')
        ->and($december->refresh()->status)->toBe(RecurringOccurrenceStatus::Recorded)
        ->and($december->transaction_id)->toBe($transaction->id)
        ->and($account->balances()->orderBy('balance_date')->pluck('balance')->all())->toBe([100000, 28750, 18750]);
});

it('keeps the confirmed amount for next time', function () {
    $this->answers->confirm(($this->waitingOn)('2027-01-12'), 71250);

    expect($this->chatGpt->refresh()->amount)->toBe(-71250);
});

it('does not let an older answer replace a newer amount', function () {
    $december = ($this->waitingOn)('2026-12-12');
    $this->answers->confirm(($this->waitingOn)('2027-01-12'), 72000);

    $this->answers->confirm($december, 71000);

    expect($this->chatGpt->refresh()->amount)->toBe(-72000);
});

it('keeps income positive', function () {
    $salary = RecurringTransaction::factory()->for($this->user)->asksAmount()->create(['amount' => 3000000]);

    expect($this->answers->confirm(($this->waitingOn)('2027-01-15', $salary), 3100000)->amount)->toBe(3100000);
});

it('confirms a waiting date of a paused series', function () {
    $this->chatGpt->update(['paused_at' => now()]);

    $this->answers->confirm(($this->waitingOn)('2027-01-12'), 70000);

    expect(Transaction::query()->count())->toBe(1)
        ->and($this->chatGpt->refresh()->isPaused())->toBeTrue();
});

it('skips only that date', function () {
    $january = ($this->waitingOn)('2027-01-12');

    $this->answers->skip($january);

    expect($january->refresh()->status)->toBe(RecurringOccurrenceStatus::Skipped)
        ->and(Transaction::query()->count())->toBe(0)
        ->and($this->chatGpt->refresh()->next_period)->toBe(2);
});

it('answers once', function (string $first, string $second, int $recorded) {
    $january = ($this->waitingOn)('2027-01-12');
    // Another tab, which loaded it while it was still waiting.
    $otherTab = RecurringOccurrence::query()->findOrFail($january->id);
    $answer = fn (string $how, RecurringOccurrence $occurrence) => $how === 'confirm'
        ? $this->answers->confirm($occurrence, 70000)
        : $this->answers->skip($occurrence);

    $answer($first, $january);

    expect(fn () => $answer($second, $otherTab))->toThrow(ValidationException::class, 'This one was already answered.')
        ->and(Transaction::query()->count())->toBe($recorded);
})->with([
    'confirm twice' => ['confirm', 'confirm', 1],
    'confirm, then skip' => ['confirm', 'skip', 1],
    'skip, then confirm' => ['skip', 'confirm', 0],
]);

it('refuses an account that no longer takes transactions', function () {
    $january = ($this->waitingOn)('2027-01-12');
    $this->chatGpt->account->delete();

    expect(fn () => $this->answers->confirm($january, 70000))
        ->toThrow(ValidationException::class, 'This account no longer takes new transactions.')
        ->and($january->refresh()->status)->toBe(RecurringOccurrenceStatus::Waiting);
});
