<?php

namespace App\Http\Requests\Recurring;

use App\Enums\ForecastFrequency;
use App\Http\Requests\Concerns\ValidatesUserOwnedResources;
use App\Models\Account;
use App\Models\RecurringTransaction;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

/**
 * A recurring transaction being set up or edited. The amount comes positive;
 * its sign follows from the type. It starts today or later, so setting one up
 * never adds past transactions.
 */
class SaveRecurringTransactionRequest extends FormRequest
{
    use ValidatesUserOwnedResources;

    public const MAX_AMOUNT = 100_000_000_000;

    private const MAX_INSTALLMENTS = 600;

    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'type' => ['required', Rule::in(['expense', 'income'])],
            'name' => ['required', 'string', 'max:255'],
            'amount' => ['required', 'integer', 'min:1', 'max:'.self::MAX_AMOUNT],
            'account_id' => ['required', 'string', $this->userOwned('accounts')],
            'category_id' => ['nullable', 'string', $this->userOwned('categories')],
            'notes' => ['nullable', 'string', 'max:5000'],
            'frequency' => ['required', Rule::enum(ForecastFrequency::class)->except([ForecastFrequency::Once])],
            'next_due_on' => ['required', 'date_format:Y-m-d'],
            'ends' => ['required', Rule::in(['never', 'on_date', 'installments'])],
            'ends_on' => ['exclude_unless:ends,on_date', 'required', 'date_format:Y-m-d', 'after_or_equal:next_due_on'],
            'installments_total' => ['exclude_unless:ends,installments', 'required', 'integer', 'min:1', 'max:'.self::MAX_INSTALLMENTS],
            'next_installment' => ['exclude_unless:ends,installments', 'required', 'integer', 'min:1', 'lte:installments_total'],
            'ask_amount' => ['required', 'boolean'],
        ];
    }

    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if ($validator->errors()->isNotEmpty()) {
                    return;
                }

                if (! $this->account()->acceptsManualMovements()) {
                    $validator->errors()->add('account_id', __('This account no longer takes new transactions.'));
                }

                if (! $this->keepsNextDate() && $this->input('next_due_on') < $this->user()->localToday()->toDateString()) {
                    $validator->errors()->add('next_due_on', __('Choose today or a later date.'));
                }
            },
        ];
    }

    /**
     * What to store. The dates start again from a new anchor only when the
     * schedule changed: keeping the old one is what brings a payment on the
     * 31st back after a shorter month.
     *
     * @return array<string, mixed>
     */
    public function attributesToSave(): array
    {
        $amount = $this->integer('amount');

        return [
            'account_id' => $this->account()->id,
            'currency_code' => $this->account()->currency_code,
            'category_id' => $this->validated('category_id'),
            'name' => $this->validated('name'),
            'notes' => $this->validated('notes'),
            'amount' => $this->validated('type') === 'expense' ? -$amount : $amount,
            'frequency' => $this->validated('frequency'),
            'ends_on' => $this->validated('ends_on'),
            'installments_total' => $this->validated('installments_total'),
            'next_installment' => $this->validated('next_installment'),
            'ask_amount' => $this->boolean('ask_amount'),
            ...($this->keepsNextDate() && $this->series()?->frequency->value === $this->validated('frequency')
                ? []
                : ['anchor_date' => $this->validated('next_due_on'), 'next_period' => 0]),
        ];
    }

    private function keepsNextDate(): bool
    {
        return $this->series()?->nextDueOn() === $this->input('next_due_on');
    }

    private function series(): ?RecurringTransaction
    {
        $series = $this->route('recurringTransaction');

        return $series instanceof RecurringTransaction ? $series : null;
    }

    private function account(): Account
    {
        return Account::query()->findOrFail($this->input('account_id'));
    }
}
