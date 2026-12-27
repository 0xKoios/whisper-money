<?php

use App\Enums\AccountType;
use App\Enums\RecurringOccurrenceStatus;
use App\Models\Account;
use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use App\Models\Transaction;
use App\Models\User;

use function Pest\Laravel\actingAs;

/**
 * The calendar of what repeats, beside the transactions: there on opening the
 * page, and in step with the list and the navigation's count.
 */
beforeEach(function () {
    // Bypass the Stripe-backed subscription gate; gating itself is covered elsewhere.
    config(['subscriptions.enabled' => false]);

    $this->user = User::factory()->onboarded()->create(['currency_code' => 'THB']);
    $this->account = Account::factory()->create([
        'user_id' => $this->user->id,
        'name' => 'Card',
        'type' => AccountType::CreditCard,
        'currency_code' => 'THB',
    ]);

    actingAs($this->user);
});

/** The page on a laptop, in the server's time zone so both agree on today. */
function visitTransactionsWithCalendar(bool $dark = false): mixed
{
    $page = visit('/transactions')->withTimezone('UTC');

    return ($dark ? $page->inDarkMode() : $page)->resize(1440, 900);
}

/** A date that waits for its amount, due today. */
function waitingChatGpt(): RecurringOccurrence
{
    $series = RecurringTransaction::factory()->asksAmount()->create([
        'user_id' => test()->user->id,
        'account_id' => test()->account->id,
        'name' => 'ChatGPT',
        'amount' => -70000,
        'anchor_date' => now()->toDateString(),
        'next_period' => 1,
    ]);

    return RecurringOccurrence::factory()->waiting()->create([
        'recurring_transaction_id' => $series->id,
        'due_on' => now()->toDateString(),
    ]);
}

it('shows the calendar without a click, and another month on demand', function (bool $dark) {
    $nextMonth = now()->startOfMonth()->addMonth();
    RecurringTransaction::factory()->create([
        'user_id' => $this->user->id,
        'account_id' => $this->account->id,
        'anchor_date' => $nextMonth->toDateString(),
    ]);

    visitTransactionsWithCalendar($dark)
        ->assertPresent('[data-test="recurring-panel"]')
        ->assertSeeIn('[data-test="recurring-panel"] h2', now()->format('F Y'))
        ->waitForText('Still to come this month', 5)
        ->click('button[aria-label="Next month"]')
        ->assertSeeIn('[data-test="recurring-panel"] h2', $nextMonth->format('F Y'))
        ->assertSeeIn('[data-testid="recurring-entries"]', 'Netflix')
        ->click('button[aria-label="Previous month"]')
        ->waitForText('Still to come this month', 5)
        ->assertNoJavascriptErrors();
})->with(['light' => false, 'dark' => true]);

it('records an expense that starts today as soon as it is added', function () {
    visitTransactionsWithCalendar()
        ->click('Add recurring')
        ->waitForText('Set it up once and it is recorded on each due date.', 5)
        ->fill('#recurring-name', 'Netflix')
        ->fill('#recurring-amount', '419')
        ->click('Save')
        ->assertPresent('[data-testid="transaction-list-row"]:has-text("Netflix")')
        ->assertPresent('[data-testid="recurring-mark"]')
        ->assertNotPresent('[role="dialog"]')
        ->assertNoJavascriptErrors();

    expect(Transaction::query()->sole()->amount)->toBe(-41900);
});

it('confirms a waiting amount after changing it', function () {
    $occurrence = waitingChatGpt();

    visitTransactionsWithCalendar()
        ->waitForText('Not counted in your balance or spending yet', 5)
        ->assertPresent('[data-test="transactions-action-required"]')
        ->assertNotPresent('[data-testid="transaction-list-row"]')
        ->fill('[data-test="recurring-waiting"] input', '712.50')
        ->click('Confirm')
        ->assertPresent('[data-testid="transaction-list-row"]:has-text("ChatGPT")')
        ->assertMissing('[data-test="recurring-waiting"]')
        ->assertMissing('[data-test="transactions-action-required"]')
        ->assertNoJavascriptErrors();

    expect(Transaction::query()->sole()->amount)->toBe(-71250)
        ->and($occurrence->refresh()->status)->toBe(RecurringOccurrenceStatus::Recorded);
});

it('skips a waiting amount without recording anything', function () {
    $occurrence = waitingChatGpt();

    visitTransactionsWithCalendar()
        ->waitForText('Not counted in your balance or spending yet', 5)
        ->click('Skip this one')
        ->assertMissing('[data-test="recurring-waiting"]')
        ->assertMissing('[data-test="transactions-action-required"]')
        ->assertNoJavascriptErrors();

    expect(Transaction::query()->count())->toBe(0)
        ->and($occurrence->refresh()->status)->toBe(RecurringOccurrenceStatus::Skipped);
});

it('pauses and deletes from the menu of a series', function () {
    RecurringTransaction::factory()->create([
        'user_id' => $this->user->id,
        'account_id' => $this->account->id,
        'anchor_date' => now()->startOfMonth()->addMonth()->toDateString(),
    ]);

    visitTransactionsWithCalendar()
        ->click('button[aria-label="Next month"]')
        ->click('button[aria-label="Options for Netflix"]')
        ->click('[role="menuitem"]:has-text("Pause")')
        ->waitForText('Paused (1)', 5)
        ->click('button[aria-label="Options for Netflix"]')
        ->click('[role="menuitem"]:has-text("Delete")')
        ->waitForText('Delete “Netflix”?', 5)
        ->click('[role="alertdialog"] button:has-text("Delete")')
        ->assertMissing('[role="alertdialog"]')
        ->assertDontSee('Paused (1)')
        ->assertNoJavascriptErrors();

    expect(RecurringTransaction::query()->count())->toBe(0);
});

it('stays hidden once hidden, which gives the list its columns back', function () {
    Transaction::factory()->create([
        'user_id' => $this->user->id,
        'account_id' => $this->account->id,
        'description' => 'Lunch',
    ]);
    waitingChatGpt();

    visitTransactionsWithCalendar()
        ->assertPresent('[data-testid="transaction-list-layout"][data-layout="list"]')
        ->click('button[aria-label="Hide calendar"]')
        ->assertPresent('[data-testid="transaction-list-layout"][data-layout="table"]')
        ->assertScript('document.activeElement.getAttribute("aria-label")', 'Show calendar')
        ->navigate('/transactions')
        ->assertPresent('button[aria-label="Show calendar"]')
        ->assertNotPresent('[data-test="recurring-panel"]')
        // What waits is never hidden with it.
        ->assertPresent('[data-test="recurring-waiting"]')
        ->click('button[aria-label="Show calendar"]')
        ->assertPresent('[data-test="recurring-panel"]')
        ->assertNoJavascriptErrors();
});

it('gives the list its columns beside the calendar in a wide window', function () {
    Transaction::factory()->create([
        'user_id' => $this->user->id,
        'account_id' => $this->account->id,
        'description' => 'Lunch',
    ]);
    $columnPicker = '[data-test="transaction-filters"] button[aria-label="Columns"]';

    visitTransactionsWithCalendar()
        ->resize(1600, 900)
        ->assertPresent('[data-test="recurring-panel"]')
        ->assertPresent('[data-testid="transaction-list-layout"][data-layout="table"]')
        ->assertVisible($columnPicker)
        ->resize(1280, 900)
        ->assertPresent('[data-testid="transaction-list-layout"][data-layout="list"]')
        // Nothing to choose the columns of.
        ->assertMissing($columnPicker)
        ->assertScript('document.querySelector(\'[data-test="transaction-filters"] > div\').offsetHeight', 36)
        ->resize(1024, 900)
        ->assertNotPresent('[data-test="recurring-panel"]')
        ->assertVisible('button[aria-label="Show calendar"]')
        ->assertNoJavascriptErrors();
});

it('draws what waits as high as the place kept for it', function () {
    waitingChatGpt();

    // RecurringWaitingSkeleton: 42 for the heading, 63 for each row.
    visitTransactionsWithCalendar()
        ->waitForText('Not counted in your balance or spending yet', 5)
        ->assertScript('document.querySelector(\'[data-test="recurring-waiting"]\').offsetHeight', 105)
        ->assertNoJavascriptErrors();
});

it('draws the days square and the calendar as plain as the list beside it', function () {
    visitTransactionsWithCalendar()
        ->resize(1440, 900)
        ->assertPresent('[data-test="recurring-panel"]')
        ->assertScript(<<<'JS'
            (() => {
                const { width, height } = document.querySelector('[data-test="recurring-panel"] button[aria-current="date"]').getBoundingClientRect();

                return Math.abs(width - height) < 1;
            })()
        JS)
        ->assertNotPresent('[data-test="recurring-panel"][data-slot="card"]')
        ->assertNoJavascriptErrors();
});
