<?php

use App\Models\RecurringOccurrence;
use App\Models\RecurringTransaction;
use Illuminate\Database\UniqueConstraintViolationException;

it('finds due dates from the anchor, so the 31st comes back after February', function () {
    $salary = RecurringTransaction::factory()->create(['anchor_date' => '2027-01-31', 'next_period' => 0]);

    $dates = collect([0, 1, 2])->map(fn (int $period): ?string => $salary->fill(['next_period' => $period])->nextDueOn());

    expect($dates->all())->toBe(['2027-01-31', '2027-02-28', '2027-03-31']);
});

it('has no next date once the installments or the end date are over', function () {
    $phone = RecurringTransaction::factory()->installments(total: 10, next: 11)->create();
    $gym = RecurringTransaction::factory()->create([
        'anchor_date' => '2027-01-10',
        'next_period' => 1,
        'ends_on' => '2027-02-09',
    ]);

    expect($phone->nextDueOn())->toBeNull()
        ->and($gym->nextDueOn())->toBeNull();
});

it('still falls due on its end date', function () {
    $gym = RecurringTransaction::factory()->create([
        'anchor_date' => '2027-01-10',
        'next_period' => 1,
        'ends_on' => '2027-02-10',
    ]);

    expect($gym->nextDueOn())->toBe('2027-02-10');
});

it('names an installment with its number', function () {
    $phone = RecurringTransaction::factory()->installments(total: 10, next: 4)->create(['name' => 'ผ่อน iPhone']);

    expect($phone->entryName(4))->toBe('ผ่อน iPhone (4/10)')
        ->and($phone->entryName(null))->toBe('ผ่อน iPhone');
});

it('allows one occurrence per due date', function () {
    $series = RecurringTransaction::factory()->create();

    RecurringOccurrence::factory()->count(2)->for($series)->create(['due_on' => '2027-01-05']);
})->throws(UniqueConstraintViolationException::class);
