<?php

namespace App\Http\Controllers\Recurring;

use App\Http\Controllers\Controller;
use App\Models\RecurringTransaction;
use App\Services\Recurring\RecurringRecorder;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\Response;
use Illuminate\Validation\ValidationException;

class RecurringPauseController extends Controller
{
    use AuthorizesRequests;

    public function store(RecurringTransaction $recurringTransaction): Response
    {
        $this->authorize('update', $recurringTransaction);

        $recurringTransaction->update(['paused_at' => now(), 'pause_reason' => null]);

        return response()->noContent();
    }

    /**
     * Carry on from the next date: the ones that fell in the pause are left
     * out, and an installment plan goes on from the number it was at.
     */
    public function destroy(RecurringTransaction $recurringTransaction, RecurringRecorder $recorder): Response
    {
        $this->authorize('update', $recurringTransaction);

        if (! $recurringTransaction->account?->acceptsManualMovements()) {
            throw ValidationException::withMessages(['account_id' => __('This account no longer takes new transactions.')]);
        }

        $today = $recurringTransaction->user->localToday()->toDateString();

        while (($dueOn = $recurringTransaction->nextDueOn()) !== null && $dueOn < $today) {
            $recurringTransaction->next_period++;
        }

        $recurringTransaction->fill(['paused_at' => null, 'pause_reason' => null])->save();
        $recorder->recordDue($recurringTransaction);

        return response()->noContent();
    }
}
