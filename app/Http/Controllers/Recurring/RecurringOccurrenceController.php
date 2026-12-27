<?php

namespace App\Http\Controllers\Recurring;

use App\Http\Controllers\Controller;
use App\Http\Requests\Recurring\ConfirmRecurringOccurrenceRequest;
use App\Models\RecurringOccurrence;
use App\Services\Recurring\RecurringAnswers;
use Illuminate\Foundation\Auth\Access\AuthorizesRequests;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Response;

/**
 * Answering a due date that waits for its amount.
 */
class RecurringOccurrenceController extends Controller
{
    use AuthorizesRequests;

    public function __construct(private RecurringAnswers $answers) {}

    public function confirm(ConfirmRecurringOccurrenceRequest $request, RecurringOccurrence $occurrence): JsonResponse
    {
        $this->authorize('update', $occurrence->recurringTransaction);

        $transaction = $this->answers->confirm($occurrence, $request->integer('amount'));

        return response()->json(['transactionId' => $transaction->id]);
    }

    public function skip(RecurringOccurrence $occurrence): Response
    {
        $this->authorize('update', $occurrence->recurringTransaction);

        $this->answers->skip($occurrence);

        return response()->noContent();
    }
}
