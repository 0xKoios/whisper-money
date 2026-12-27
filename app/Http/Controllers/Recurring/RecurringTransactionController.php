<?php

namespace App\Http\Controllers\Recurring;

use App\Enums\RecurringOccurrenceStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\Recurring\SaveRecurringTransactionRequest;
use App\Http\Requests\Recurring\ShowRecurringMonthRequest;
use App\Models\RecurringTransaction;
use App\Services\Recurring\RecurringMonth;
use App\Services\Recurring\RecurringRecorder;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;
use Illuminate\Support\Facades\DB;

/**
 * The recurring panel beside the transactions: a month of it, and setting up,
 * editing and deleting what repeats. A date that is due today is recorded on
 * the spot rather than at the next hourly run.
 */
class RecurringTransactionController extends Controller
{
    use AuthorizesRequests;

    public function index(ShowRecurringMonthRequest $request, RecurringMonth $month): JsonResponse
    {
        return response()->json($month->for($request->user(), $request->month()));
    }

    public function store(SaveRecurringTransactionRequest $request, RecurringRecorder $recorder): JsonResponse
    {
        $series = RecurringTransaction::query()->create([
            ...$request->attributesToSave(),
            'user_id' => $request->user()->id,
        ]);
        $recorder->recordDue($series);

        return response()->json(['id' => $series->id], 201);
    }

    public function update(SaveRecurringTransactionRequest $request, RecurringTransaction $recurringTransaction, RecurringRecorder $recorder): JsonResponse
    {
        $this->authorize('update', $recurringTransaction);

        // What already fell due is recorded as it was, before the change. In an
        // account that is gone it cannot be, and goes to the new one.
        if ($recurringTransaction->account?->acceptsManualMovements()) {
            $recorder->recordDue($recurringTransaction);
        }

        DB::transaction(function () use ($request, $recurringTransaction): void {
            $current = RecurringTransaction::query()->lockForUpdate()->findOrFail($recurringTransaction->id);
            $current->update($request->attributesToSave($current));
        });
        $recorder->recordDue($recurringTransaction);

        return response()->json(['id' => $recurringTransaction->id]);
    }

    public function destroy(RecurringTransaction $recurringTransaction, RecurringRecorder $recorder): Response
    {
        $this->authorize('delete', $recurringTransaction);

        $recorder->recordDue($recurringTransaction);

        DB::transaction(function () use ($recurringTransaction): void {
            $recurringTransaction->occurrences()->where('status', RecurringOccurrenceStatus::Waiting)->delete();
            $recurringTransaction->delete();
        });

        return response()->noContent();
    }
}
