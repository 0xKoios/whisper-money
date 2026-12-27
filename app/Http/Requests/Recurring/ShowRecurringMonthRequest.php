<?php

namespace App\Http\Requests\Recurring;

use Illuminate\Foundation\Http\FormRequest;

class ShowRecurringMonthRequest extends FormRequest
{
    /**
     * How far ahead a month can be planned: every date up to it is counted.
     */
    private const YEARS_AHEAD = 50;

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
            'month' => ['required', 'date_format:Y-m', 'before:'.now()->addYears(self::YEARS_AHEAD)->format('Y-m')],
        ];
    }

    public function month(): string
    {
        return (string) $this->validated('month');
    }
}
