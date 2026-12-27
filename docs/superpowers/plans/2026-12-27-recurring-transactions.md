# Recurring Transactions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Salary, subscriptions, bills and installments are set up once, recorded on their due day, and always visible in a calendar beside the transactions list.

**Architecture:** Two new tables hold the series and what happened on each due date. One service (`RecurringRecorder`) turns due dates into transactions through the existing `TransactionWriter`; an hourly command and the create/edit endpoints call it. A JSON endpoint gives one month (recorded, waiting, planned) to a new React panel on the Transactions page.

**Tech Stack:** Laravel 13, Pest, MySQL 8; React 19, Inertia v3, Tailwind v4, Vitest. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-27-recurring-transactions-design.md` (in Thai). The look is variant E in `resources/js/prototypes/recurring-transactions/variants.tsx` on branch `prototype/recurring-transactions`: read it, don't copy it.

## Global Constraints

- UI copy, code, comments and commits in English, exactly as quoted here. All copy goes through `__()`, and every new key needs a translation in `lang/es.json` and `lang/fr.json` (`tests/Feature/LocalizationTest.php` enforces it): append them at the end of each file, in the task that adds the copy.
- Before editing, read the `.ai/rules/*.md` files whose globs match, `docs/design-system.md` for UI, and use Laravel Boost `search-docs`.
- Money is integer minor units, signed (expense negative). Show it with `AmountDisplay`. Income is `text-success` with `+`; expenses are the foreground colour; never red. Waiting uses the `warning` token. Dark mode must work.
- "Today" is always the owner's `User::localToday()`.
- Due dates are always `frequency->occurrence(anchor_date, next_period)`, never the previous date plus a step.
- Never run tests against the real install (`whisper-money-home-*` containers): `RefreshDatabase` wipes its database. Use only the test container of Task 1.
- Keep existing files' diffs minimal. Do not touch `edit-transaction-dialog.tsx`, the Forecast code or the "Recurring charges" panel.
- Commits are local. No push, no pull request, no change to the real install without the user's explicit yes.
- End every commit message with `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

**Refinement of the spec:** `recurring_occurrences` has no `amount` column. A recorded occurrence reads its amount from its transaction, so later edits show in the calendar; a waiting one is prefilled from the series' current amount.

## Review Focus

- A recorded transaction is later **split**: the original is soft-deleted, but the calendar must still count the payment (test in Task 4).
- Confirming with an **empty or zero amount**: refused with a message, still waiting (Task 5).
- The **same item answered in two tabs**: the second answer gets a clear message and creates nothing (Tasks 3 and 5).
- The user's **timezone moves west** after a payment was recorded: no duplicate, no error (Task 2).
- The **server cannot be reached** while changing month or confirming: the panel says so and offers a retry, and the typed amount stays (Tasks 6 and 7).

## File Map

Backend, new: `app/Models/RecurringTransaction.php`, `app/Models/RecurringOccurrence.php`, `app/Enums/RecurringOccurrenceStatus.php`, their factories and one migration; `app/Services/Recurring/RecurringRecorder.php` (due dates to records), `RecurringAnswers.php` (confirm, skip), `RecurringMonth.php` (what the panel shows); `app/Console/Commands/RecordRecurringTransactions.php`; `app/Http/Controllers/Recurring/{RecurringTransactionController,RecurringPauseController,RecurringOccurrenceController}.php`; `app/Http/Requests/Recurring/{SaveRecurringTransactionRequest,ShowRecurringMonthRequest,ConfirmRecurringOccurrenceRequest}.php`; `app/Policies/RecurringTransactionPolicy.php`.

Frontend, new: `resources/js/types/recurring.ts`, `resources/js/lib/recurring-calendar.ts`, `resources/js/hooks/use-recurring-transactions.ts`, `resources/js/hooks/use-recurring-panel-visibility.ts`, `resources/js/components/recurring/{recurring-panel,recurring-calendar,recurring-entry-list,recurring-waiting-card,recurring-form-dialog,recurring-delete-dialog,recurring-mark}.tsx`.

Existing files touched: `routes/web.php`, `routes/console.php`, `app/Http/Middleware/HandleInertiaRequests.php`, `resources/js/types/index.d.ts`, `resources/js/components/nav-main.tsx`, `resources/js/pages/transactions/index.tsx`, `lang/es.json`, `lang/fr.json`.

---

### Task 1: Branch, test database and tables

**Files:**

- Create: the migration, both models, the enum, both factories, `app/Policies/RecurringTransactionPolicy.php`
- Test: `tests/Feature/Recurring/RecurringModelsTest.php`

**Interfaces (produces):**

- `enum RecurringOccurrenceStatus: string { Waiting='waiting', Recorded='recorded', Skipped='skipped' }`
- `RecurringTransaction`: columns below; relations `user()`, `account()`, `category()`, `occurrences()`; `nextDueOn(): ?string` (`Y-m-d`, null when finished; pausing does not change it); `entryName(?int $installment): string`; `isPaused(): bool`
- `RecurringOccurrence`: relations `recurringTransaction()` (`withTrashed`), `transaction()` (`withTrashed`)
- Factory states: `asksAmount()`, `installments(int $total, int $next)`, `paused()`; the occurrence factory has `waiting()`, `skipped()`

- [ ] **Step 1: Keep the prototype on its own branch and start clean**

```bash
git add package.json resources/js/prototypes docs/superpowers
git commit -m "docs(recurring): prototype, design and plan for recurring transactions"
git switch -c feature/recurring-transactions main
git checkout prototype/recurring-transactions -- docs/superpowers
git commit -m "docs(recurring): design and plan for recurring transactions"
```

- [ ] **Step 2: Start a throwaway test database and check the baseline**

```bash
docker run -d --rm --name whisper-money-test-mysql --tmpfs /var/lib/mysql \
  -e MYSQL_ALLOW_EMPTY_PASSWORD=1 -e MYSQL_DATABASE=whisper_money_test \
  -p 127.0.0.1:3316:3306 mysql:8.0
export DB_HOST=127.0.0.1 DB_PORT=3316 DB_DATABASE=whisper_money_test DB_USERNAME=root DB_PASSWORD=
php artisan test --compact tests/Feature/Forecast/RefreshForecastsCommandTest.php
```

Expected: PASS. Every `php artisan test` below needs these variables. The host has PHP 8.6 while the project targets 8.5: if the baseline fails for that reason, run PHP in the `whisper-money-php` image instead and do not change the code to suit 8.6.

- [ ] **Step 3: Write the failing tests**

```php
it('finds due dates from the anchor, so the 31st comes back after February', function () {
    $salary = RecurringTransaction::factory()->create(['anchor_date' => '2027-01-31', 'next_period' => 0]);
    $dates = collect([0, 1, 2])->map(fn (int $n) => $salary->fill(['next_period' => $n])->nextDueOn());
    expect($dates->all())->toBe(['2027-01-31', '2027-02-28', '2027-03-31']);
});

it('has no next date once the installments or the end date are over', function () {
    $phone = RecurringTransaction::factory()->installments(total: 10, next: 11)->create();
    $gym = RecurringTransaction::factory()->create(['anchor_date' => '2027-01-10', 'next_period' => 1, 'ends_on' => '2027-02-09']);
    expect($phone->nextDueOn())->toBeNull()->and($gym->nextDueOn())->toBeNull();
});

it('still falls due on its end date', function () {
    $gym = RecurringTransaction::factory()->create(['anchor_date' => '2027-01-10', 'next_period' => 1, 'ends_on' => '2027-02-10']);
    expect($gym->nextDueOn())->toBe('2027-02-10');
});

it('names an installment with its number', function () {
    $phone = RecurringTransaction::factory()->installments(10, 4)->create(['name' => 'ผ่อน iPhone']);
    expect($phone->entryName(4))->toBe('ผ่อน iPhone (4/10)')->and($phone->entryName(null))->toBe('ผ่อน iPhone');
});

it('allows one occurrence per due date', function () {
    $series = RecurringTransaction::factory()->create();
    RecurringOccurrence::factory()->count(2)->for($series)->create(['due_on' => '2027-01-05']);
})->throws(UniqueConstraintViolationException::class);
```

- [ ] **Step 4: Run them:** `php artisan test --compact tests/Feature/Recurring/RecurringModelsTest.php`. Expected: FAIL, class not found.

- [ ] **Step 5: Implement.** One migration creates both tables:

`recurring_transactions`: `uuid id` primary; `user_id` constrained, cascade; `uuid space_id` nullable, indexed; `account_id` constrained, cascade; `category_id` nullable, null on delete; `string name`; `text notes` nullable; `bigInteger amount`; `char currency_code(3)`; `string frequency`; `date anchor_date`; `unsignedInteger next_period` default 0; `date ends_on` nullable; `unsignedSmallInteger installments_total` and `next_installment` nullable; `boolean ask_amount` default false; `timestamp paused_at` nullable; `string pause_reason` nullable; timestamps; soft deletes.

`recurring_occurrences`: `uuid id` primary; `recurring_transaction_id` constrained, cascade; `date due_on`; `unsignedSmallInteger installment` nullable; `string status`; `transaction_id` nullable, null on delete; timestamps; `unique(recurring_transaction_id, due_on)`; index on `status`.

Models use `HasFactory, HasUuids`; the series also `BelongsToSpace, SoftDeletes`. Cast `frequency` to `ForecastFrequency`, dates to `date:Y-m-d`. The policy uses the existing `HandlesUserOwnership`. The factory's default is monthly, `-41900`, `THB`, on a checking account of the same user, anchored on 2027-01-15.

- [ ] **Step 6: Run the tests.** Expected: PASS. Run `vendor/bin/pint --dirty --format agent`.
- [ ] **Step 7: Commit** `feat(recurring): add the recurring series and their occurrences`

### Task 2: Record what is due

**Files:**

- Create: `app/Services/Recurring/RecurringRecorder.php`, `app/Console/Commands/RecordRecurringTransactions.php`
- Modify: `routes/console.php`
- Test: `tests/Feature/Recurring/RecordRecurringTransactionsTest.php`

**Interfaces:**

- Consumes: Task 1; `TransactionWriter::create(User, Space, Account, array $fields, array $labelIds, bool $updateBalance): WrittenTransaction`; `Account::acceptsManualMovements()`
- Produces: `RecurringRecorder::recordDue(RecurringTransaction $series): int` (dates handled), `RecurringRecorder::writeTransaction(RecurringTransaction $series, RecurringOccurrence $occurrence, int $amount): Transaction` (writes it and marks the occurrence recorded; the caller holds the DB transaction), `RecurringRecorder::atomically(Closure $callback): mixed`, `RecurringRecorder::ACCOUNT_UNAVAILABLE = 'account_unavailable'`; command `recurring:record`

- [ ] **Step 1: Write the failing tests.** `beforeEach` travels to `2027-01-15 05:00:00` UTC with a user in `Asia/Bangkok`. Each `it` runs `$this->artisan('recurring:record')->assertSuccessful()`.

| Test                                                     | Arrange                                                                                                          | Assert                                                                                                                                                                                     |
| -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| records a fixed amount on its day                        | Netflix, −41900, due 15 Jan, category, notes                                                                     | one transaction: description `Netflix`, −41900, `2027-01-15`, same account, category and notes, source `manually_created`; occurrence `recorded` and linked; `nextDueOn()` is `2027-02-15` |
| does nothing before the day                              | due 16 Jan                                                                                                       | 0 transactions, 0 occurrences                                                                                                                                                              |
| goes by the owner's day, not the server's                | travel to `2027-01-15 18:00` UTC, due 16 Jan                                                                     | 1 transaction dated `2027-01-16`                                                                                                                                                           |
| is safe to run again                                     | run twice                                                                                                        | 1 transaction                                                                                                                                                                              |
| catches up every date missed                             | monthly from `2026-11-15`                                                                                        | dates `2026-11-15, 2026-12-15, 2027-01-15`                                                                                                                                                 |
| asks instead of recording                                | `asksAmount()`, due 12 Jan                                                                                       | 0 transactions; occurrence `waiting`; account balance unchanged                                                                                                                            |
| numbers installments and stops                           | `installments(10, 9)`, monthly from `2026-11-05`                                                                 | descriptions end `(9/10)`, `(10/10)`; 2 transactions; `nextDueOn()` null                                                                                                                   |
| leaves paused and deleted series alone                   | one paused, one soft-deleted, both due                                                                           | 0 transactions                                                                                                                                                                             |
| does not bring back a deleted transaction                | run, delete the transaction, run                                                                                 | 0 live transactions                                                                                                                                                                        |
| does not duplicate a date after the timezone moves west  | run, set `America/Los_Angeles`, re-anchor to 15 Jan with `next_period` 0, travel to 16 Jan Los Angeles time, run | still 1 transaction; `next_period` is 1                                                                                                                                                    |
| does not use up an installment on a date already handled | `installments(10, 4)` with an existing occurrence on the due date                                                | `next_installment` still 4, `next_period` advanced                                                                                                                                         |
| pauses when the account is gone, archived or connected   | dataset of the three                                                                                             | 0 transactions; `paused_at` set; `pause_reason` `account_unavailable`                                                                                                                      |
| records without a category once it was deleted           | soft-delete the category                                                                                         | transaction's `category_id` null                                                                                                                                                           |
| moves a cash account's balance                           | checking account, balance 100000                                                                                 | latest balance 58100                                                                                                                                                                       |
| one failing series does not stop the rest                | mock the recorder to throw on the first of two                                                                   | second is recorded; exception reported; command succeeds                                                                                                                                   |
| announces the transaction only after the commit          | listen to `TransactionCreated`, record `DB::transactionLevel()`                                                  | equals the level measured before the run                                                                                                                                                   |

Also assert the schedule holds `recurring:record` hourly, as `RefreshForecastsCommandTest` does for its command.

- [ ] **Step 2: Run them.** Expected: FAIL, command not defined.
- [ ] **Step 3: Implement.** Per date, inside `atomically()`:

```php
public function atomically(Closure $callback): mixed
{
    // Budgets, rules and AI react to a transaction that is really there.
    return Event::defer(fn (): mixed => DB::transaction($callback), [TransactionCreated::class]);
}
```

`recordDue()` loops: lock and re-read the series (`lockForUpdate`); stop if missing, paused, finished or its `nextDueOn()` is after the owner's today; if the account is null or not `acceptsManualMovements()`, pause it with the reason and stop; if an occurrence already exists on that date, advance `next_period` only; otherwise create the occurrence (`waiting` when `ask_amount`, else through `writeTransaction()`), then advance `next_period` and, for installments, `next_installment`. The command walks unpaused series with `lazyById()`, and wraps each in `try/catch (Throwable)` with `report()`. Schedule: `Schedule::command('recurring:record')->hourly()->withoutOverlapping(60);`

- [ ] **Step 4: Run the tests.** Expected: PASS. Run Pint.
- [ ] **Step 5: Commit** `feat(recurring): record due transactions every hour`

### Task 3: Confirm and skip

**Files:**

- Create: `app/Services/Recurring/RecurringAnswers.php`
- Test: `tests/Feature/Recurring/RecurringAnswersTest.php`

**Interfaces:**

- Consumes: `RecurringRecorder::atomically()`, `writeTransaction()`
- Produces: `RecurringAnswers::confirm(RecurringOccurrence $occurrence, int $amount): Transaction` (`$amount` positive; the sign comes from the series), `RecurringAnswers::skip(RecurringOccurrence $occurrence): void`. Both throw `ValidationException` on key `occurrence` with `This one was already answered.` when it is not waiting; `confirm` throws on key `occurrence` with `This account no longer takes new transactions.` when the account is unusable.

- [ ] **Step 1: Write the failing tests**
    - `confirms on the due date, not today`: due 12 Dec 2026, today 15 Jan 2027, confirm 71250 on a −70000 series → transaction −71250 dated `2026-12-12`; occurrence `recorded`; balances from 12 Dec on moved by −71250.
    - `keeps the confirmed amount for next time` → series amount −71250.
    - `an older answer does not replace a newer amount`: confirm January at 72000, then December at 71000 → series amount stays −72000.
    - `keeps income positive`: a +3000000 series confirmed at 3100000 → +3100000.
    - `confirms a waiting date of a paused series` → recorded, still paused.
    - `skips only that date` → `skipped`, 0 transactions, `next_period` and `next_installment` unchanged.
    - `answers once`: confirm twice, confirm then skip, skip then confirm → `ValidationException` each time and at most 1 transaction.
    - `refuses an account that no longer takes transactions` → `ValidationException`, still `waiting`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**, locking the occurrence row before checking its status.
- [ ] **Step 4: Run the tests.** Expected: PASS. Run Pint.
- [ ] **Step 5: Commit** `feat(recurring): confirm or skip a waiting amount`

### Task 4: What a month holds

**Files:**

- Create: `app/Services/Recurring/RecurringMonth.php`
- Test: `tests/Feature/Recurring/RecurringMonthTest.php`

**Interfaces (produces):** `RecurringMonth::for(User $user, string $month): array`, with `$month` as `YYYY-MM`:

```php
/**
 * @return array{
 *   month: string, today: string, currencyCode: string,
 *   totals: array{income: ?int, expenses: ?int},
 *   entries: list<Entry>, waiting: list<Entry>, series: list<Series>,
 *   recordedTransactionIds: list<string>
 * }
 * Entry: {id: ?string, seriesId: string, name: string, dueOn: string, amount: int, currencyCode: string,
 *         status: 'waiting'|'recorded'|'upcoming', categoryName: ?string}
 * Series: {id, name, notes, amount, currencyCode, accountId, categoryId, categoryName, frequency, nextDueOn,
 *          endsOn, installmentsTotal, nextInstallment, lastDueOn, askAmount, paused, pauseReason}
 */
```

`entries` are ordered by date then name and leave skipped dates out. `waiting` covers every month, oldest first. `series` leaves finished ones out. `lastDueOn` is the last installment's date, or null without installments. Totals are in `$user->currency_code`, null when a rate is missing.

- [ ] **Step 1: Write the failing tests** (today 15 Jan 2027, Bangkok)
    - `plans a future month`: iPhone `installments(10, 5)` next 5 Feb and salary anchored on the 31st; February → `ผ่อน iPhone (5/10)` on `2027-02-05` and salary on `2027-02-28`, both `upcoming`.
    - `ends installments on their last month`: same phone; July holds `(10/10)`, August does not; `lastDueOn` is `2027-07-05`.
    - `lists every weekly date`: weekly from 18 Jan → 18 and 25 January.
    - `counts a yearly charge only in its month`: −950000 on 28 Jan → in January's expenses, not in February's.
    - `counts waiting but not skipped dates in the totals`.
    - `reads a recorded amount from its transaction`: edit it to −50000 → entry −50000; delete it → no entry.
    - `keeps a payment that was split`: soft-delete the original and create its parts → entry still there with the original amount.
    - `keeps the history of a deleted series`: recorded entry stays in its month, `series` empty, nothing planned.
    - `shows a paused series without planning it` → in `series` with `paused: true`, no `upcoming`.
    - `plans exactly what is later recorded`: plan March for four series (weekly, 31st, installments, yearly), travel to 31 March, run `recurring:record`, and expect the same names, dates and amounts.
    - `converts totals to the user's currency` with a stored exchange rate, and gives null without one.
    - `never shows another user's series`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Project by stepping copies of `next_period` and `next_installment` through `nextDueOn()` until past the month. Convert with `ExchangeRateService::convertOrNull()`, using today's date for future entries. Eager load: the query count must not grow with the number of series (assert it for 1 and 10 series).
- [ ] **Step 4: Run the tests.** Expected: PASS. Run Pint.
- [ ] **Step 5: Commit** `feat(recurring): work out what a month holds`

### Task 5: Endpoints

**Files:**

- Create: the three controllers and three requests
- Modify: `routes/web.php` (one block after the `forecast/recurring-charges` routes), `app/Http/Middleware/HandleInertiaRequests.php`
- Test: `tests/Feature/Recurring/RecurringEndpointsTest.php`

**Interfaces (produces):** all JSON; writes carry the `block-shared` middleware.

| Route                                                        | Name                            | Answer                  |
| ------------------------------------------------------------ | ------------------------------- | ----------------------- |
| `GET recurring-transactions?month=YYYY-MM`                   | `recurring-transactions.index`  | `RecurringMonth::for()` |
| `POST recurring-transactions`                                | `.store`                        | 201 `{id}`              |
| `PATCH recurring-transactions/{recurringTransaction}`        | `.update`                       | 200 `{id}`              |
| `DELETE recurring-transactions/{recurringTransaction}`       | `.destroy`                      | 204                     |
| `POST recurring-transactions/{recurringTransaction}/pause`   | `.pause`                        | 204                     |
| `DELETE recurring-transactions/{recurringTransaction}/pause` | `.resume`                       | 204                     |
| `POST recurring-occurrences/{occurrence}/confirm`            | `recurring-occurrences.confirm` | 200 `{transactionId}`   |
| `POST recurring-occurrences/{occurrence}/skip`               | `recurring-occurrences.skip`    | 204                     |

Resume is a `DELETE` on the pause, a small change from the spec's `POST .../resume`.

Save payload: `type` (`expense` or `income`), `name` (max 255), `amount` (integer, min 1, max 100000000000), `account_id`, `category_id?`, `notes?`, `frequency` (`ForecastFrequency` except `once`), `next_due_on` (`Y-m-d`), `ends` (`never`, `on_date`, `installments`), `ends_on`, `installments_total` (1 to 600), `next_installment` (1 to the total), `ask_amount` (boolean). Fields of an `ends` that was not chosen are stored as null.

Shared Inertia prop: `recurringWaitingCount: number`, a closure, 0 for guests.

- [ ] **Step 1: Write the failing tests**
    - `creates a series and records it when it starts today` → 1 transaction, account's currency on the series.
    - `creates a waiting date when it starts today and asks first`.
    - `starts installments part way`: total 10, next 4, first date 5 Feb → nothing recorded, `next_installment` 4.
    - `rejects`, a dataset: date before today; amount 0; `once`; next installment 11 of 10; `on_date` before the first date; another user's account; another user's category; an archived, a connected and an investment account → 422 on the matching field.
    - `editing leaves the past alone`: after one recorded payment, change name and amount → old transaction unchanged; next one uses the new values.
    - `editing without touching the schedule keeps the 31st`: salary anchored 31 Jan with next date 28 Feb, saved with the same date and frequency → `anchor_date` still `2027-01-31`.
    - `changing the date starts a new anchor` → `anchor_date` is the new date, `next_period` 0.
    - `an unchanged overdue date can be saved while paused`.
    - `resumes at the next date after today and keeps the installment number`: paused at 4/10 since November, resumed 15 Jan → nothing from the pause; next name ends `(4/10)`; next date ≥ 15 Jan.
    - `does not resume on an unusable account` → 422 on `account_id`.
    - `deletes the series and its waiting dates but no transaction`.
    - `confirm rejects an empty and a zero amount` → 422 on `amount`, still `waiting`.
    - `a second answer gets 422` with `This one was already answered.`
    - `another user gets 403` on update, delete, pause, resume, confirm and skip.
    - `rejects a malformed month`: `2027-13`, `x` → 422.
    - `shares how many wait` → prop 2 with two waiting dates, 0 for another user.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Create, edit and resume call `RecurringRecorder::recordDue()` afterwards. Edit re-anchors only when `next_due_on` or `frequency` changed. Resume moves `next_period` to the first date on or after today and clears `paused_at` and `pause_reason`. Occurrence endpoints authorize `update` on the series.
- [ ] **Step 4: Run** `php artisan test --compact tests/Feature/Recurring` and `./vendor/bin/pest --testsuite=Performance`. Expected: PASS. If a performance test counts the new shared query, reduce the query before touching the limit, and report it.
- [ ] **Step 5:** `php artisan wayfinder:generate --with-form`, Pint, then `vendor/bin/phpstan analyse --memory-limit=512M --no-progress`. Expected: no errors.
- [ ] **Step 6: Commit** `feat(recurring): endpoints to manage recurring transactions`

### Task 6: Calendar panel

**Files:**

- Create: `types/recurring.ts`, `lib/recurring-calendar.ts`, `hooks/use-recurring-transactions.ts`, `components/recurring/{recurring-panel,recurring-calendar,recurring-entry-list}.tsx` (all under `resources/js/`)
- Test: `lib/recurring-calendar.test.ts`, `components/recurring/recurring-panel.test.tsx`

**Interfaces (produces):**

- Types `RecurringEntry`, `RecurringSeries`, `RecurringMonthData`, mirroring Task 4
- `monthDays(month: string): { date: string; column: number }[]` (Monday is 1), `shiftMonth(month: string, by: number): string`
- `useRecurringTransactions(): { month, setMonth, data: RecurringMonthData | null, status: 'loading' | 'ready' | 'error', reload(): Promise<void> }`; the previous month's data stays until the new one arrives, and an older answer never replaces a newer one
- `<RecurringPanel recurring={ReturnType<typeof useRecurringTransactions>} onAdd={() => void} onEdit={(s: RecurringSeries) => void} onDelete={(s: RecurringSeries) => void} onTogglePause={(s: RecurringSeries) => void} onHide={() => void} />`

- [ ] **Step 1: Write the failing tests**
    - `monthDays('2027-01')` has 31 days and the first is column 5; `monthDays('2028-02')` has 29; `shiftMonth('2027-12', 1)` is `2028-01`.
    - Panel, with fetch mocked: title `January 2027`; `Next month` requests `month=2027-02`; `Today` appears only on another month and returns.
    - Heading above the list: `Still to come this month` (only `upcoming` entries), `Planned` in a later month, `Recorded` in an earlier one. Choosing a day lists that day under its date; choosing it again goes back; an empty list reads `Nothing recurring here.`
    - Day buttons name what they hold for screen readers, e.g. `5 January, 1 recurring`, and expose `aria-pressed`.
    - Totals show `Income` and `Expenses`; a null total shows `—`.
    - An installment row shows `4 of 10 paid · last one 5 Jul 2027` with a progress bar. Paid is `nextInstallment - 1`.
    - Paused series sit under `Paused (1)` with a `Resume` button; `account_unavailable` adds `Its account no longer takes new transactions.`
    - Row menu: `Edit`, `Pause`, `Delete`.
    - A slow January answer arriving after February's does not replace it.
    - A failed load shows `Could not load recurring transactions.` and `Try again`, which loads.
- [ ] **Step 2: Run** `bunx vitest run resources/js/lib/recurring-calendar.test.ts resources/js/components/recurring`. Expected: FAIL.
- [ ] **Step 3: Implement**, following variant E: `Card`, 7-column grid, dots `bg-success` for income, `bg-foreground` for expenses, `bg-warning` for waiting, arrow in and arrow out icons, `AmountDisplay`, skeleton on first load. Use `fetchJson`, and the existing `Progress` component.
- [ ] **Step 4: Run the tests.** Expected: PASS. Then `bun run types`.
- [ ] **Step 5: Commit** `feat(recurring): calendar panel with what is coming`

### Task 7: Waiting card, form and delete

**Files:**

- Create: `components/recurring/{recurring-waiting-card,recurring-form-dialog,recurring-delete-dialog}.tsx`
- Test: a `.test.tsx` beside each

**Interfaces:**

- Consumes: Task 5 routes through Wayfinder and `useHttp`; `AmountInput`, `CategorySelect`, `filterTransactionalAccounts`
- Produces: `<RecurringWaitingCard waiting={RecurringEntry[]} onAnswered={() => void} />`; `<RecurringFormDialog open onOpenChange accounts categories series={RecurringSeries | null} onSaved={() => void} />`; `<RecurringDeleteDialog series={RecurringSeries | null} onOpenChange onDeleted />`

- [ ] **Step 1: Write the failing tests**
    - Card: nothing drawn when empty; `2 waiting for you` and `Not counted in your balance or spending yet`; oldest first; each row has its name, `Due 12 Dec 2026`, a prefilled amount, `Confirm` and `Skip this one`.
    - Confirm sends the edited amount in minor units and calls `onAnswered`; its buttons are disabled meanwhile; an empty or zero amount disables `Confirm`.
    - A refused or failed answer shows the server's message, or `Could not save. Try again.`, and keeps the typed amount.
    - Form: `Expense` selected by default; accounts exclude archived, connected and non-transactional ones; `Ends` offers `Never`, `On a date`, `After a number of installments`; the last shows `Installments in total` and `Next one to pay`; the hint reads `Starts at 4 of 10. Earlier ones are not added.`; `Ask me for the amount first` is a switch; the date's minimum is today; server errors appear under their fields.
    - Editing prefills every field, labels the date `Next date`, and says `Changes apply from the next date on.`
    - Delete asks `Delete “Netflix”?` with `Transactions already recorded stay. Anything waiting for confirmation is removed.`
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement.** Dialog shortcuts, if any, go through the shortcut system inside `DialogContent`.
- [ ] **Step 4: Run the tests and** `bun run types`. Expected: PASS.
- [ ] **Step 5: Commit** `feat(recurring): set up, confirm and delete recurring transactions`

### Task 8: Put it on the Transactions page

**Files:**

- Create: `hooks/use-recurring-panel-visibility.ts`, `components/recurring/recurring-mark.tsx`
- Modify: `pages/transactions/index.tsx`, `components/nav-main.tsx`, `types/index.d.ts` (under `resources/js/`)
- Test: `hooks/use-recurring-panel-visibility.test.ts`, `components/nav-main.test.tsx`, `tests/Browser/RecurringTransactionsTest.php`

**Interfaces (produces):** `useRecurringPanelVisibility(): [visible: boolean, setVisible: (visible: boolean) => void]`: the choice stored in `localStorage` under `recurring-panel-visible`, otherwise visible from 1024px up.

- [ ] **Step 1: Write the failing tests**
    - Visibility: default by width, stored choice wins, blocked storage does not throw.
    - Nav: `Transactions` shows a badge `2` with the label `2 waiting for you`, `9+` past nine, none at 0; the connections badge still works.
    - Browser, with today frozen: the calendar is visible on opening `/transactions` with no click; add a monthly expense starting today and see it in the list; confirm a waiting one with a changed amount, and see the card go, the row appear and the badge drop; skip one; go to next month and back; hide the panel, reload, still hidden, show it again; no console errors, light and dark.
    - Browser: at 1440px with the panel open the list is the compact one, and hiding the panel brings the columns back.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement**
    - The table's wrapper and the panel sit in a grid, `lg:grid-cols-[minmax(0,1fr)_360px]`; the panel is sticky from `lg` up, and above the list below it.
    - The waiting card goes in `aboveRows`, stacked over the filter summary, and shows even when the panel is hidden.
    - Hidden, the panel leaves a `Show calendar` button beside the page's actions; inside it, the button is `Hide calendar`.
    - `markOf` first checks `recordedTransactionIds` and draws `RecurringMark` (a repeat icon, label `Recurring`), then falls back to `recurring.markOf`. Keep its identity stable when the ids do not change, since a new function remounts the table's cells.
    - After any change: reload the panel's data, call `source.reload`, and refresh `recurringWaitingCount` with a partial reload. Never `window.location.reload()`.
- [ ] **Step 4: Run** the Vitest files, `bun run build`, then `php artisan test --compact tests/Browser/RecurringTransactionsTest.php tests/Browser/TransactionsTest.php tests/Browser/TransactionsCompactListTest.php tests/Browser/TransactionsFiltersTest.php tests/Browser/TransactionsBulkActionsTest.php`. Expected: PASS. An existing test that fails only because the panel makes the list compact hides the panel in its setup; any other failure is a bug in this work.
- [ ] **Step 5: Commit** `feat(recurring): show the calendar beside the transactions`

### Task 9: Full check and hand over to try

- [ ] **Step 1: Run every CI check**

```bash
./vendor/bin/pest --exclude-testsuite=Browser,Performance --parallel --processes=4
vendor/bin/pint --test
vendor/bin/phpstan analyse --memory-limit=512M --no-progress
bun run types && bun run test && bun run lint && bun run format && bun run dry
php artisan crap --base=main --no-coverage
git status --short
```

Expected: all pass and nothing unexpected changed. Tests that already fail on `main` are listed, not fixed.

- [ ] **Step 2: Review the branch** against the spec and Review Focus, and fix what is found.
- [ ] **Step 3: Start a trial copy** with its own database and made-up data (the prototype's items), separate from the real install, and give the user its URL.
- [ ] **Step 4: Stop here.** Building an image, backing up and switching the real install needs the user's explicit yes, and gets its own short checklist then: back up, rehearse the migration on a restored copy, switch, check, and how to go back.
- [ ] **Step 5: Clean up** once the user is done: `docker stop whisper-money-test-mysql`, the trial copy and the prototype server.
