<?php

namespace App\Models;

use App\Enums\RecurringOccurrenceStatus;
use Carbon\Carbon;
use Database\Factories\RecurringOccurrenceFactory;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * What became of one due date of a recurring transaction: recorded, waiting
 * for its amount, or skipped. It outlives its transaction, so one the user
 * deletes is not recorded again. It keeps what the series said on that date,
 * so editing the series leaves the dates that wait alone.
 *
 * @property string $id
 * @property string $recurring_transaction_id
 * @property Carbon $due_on
 * @property int|null $installment
 * @property string $name
 * @property int $amount
 * @property string|null $account_id
 * @property string|null $category_id
 * @property string|null $notes
 * @property RecurringOccurrenceStatus $status
 * @property string|null $transaction_id
 */
class RecurringOccurrence extends Model
{
    /** @use HasFactory<RecurringOccurrenceFactory> */
    use HasFactory, HasUuids;

    protected $fillable = [
        'recurring_transaction_id',
        'due_on',
        'installment',
        'name',
        'amount',
        'account_id',
        'category_id',
        'notes',
        'status',
        'transaction_id',
    ];

    protected function casts(): array
    {
        return [
            'due_on' => 'date:Y-m-d',
            'installment' => 'integer',
            'amount' => 'integer',
            'status' => RecurringOccurrenceStatus::class,
        ];
    }

    /** @return BelongsTo<RecurringTransaction, $this> */
    public function recurringTransaction(): BelongsTo
    {
        return $this->belongsTo(RecurringTransaction::class)->withTrashed();
    }

    /**
     * A deleted one too: the amount is still in its currency.
     *
     * @return BelongsTo<Account, $this>
     */
    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class)->withTrashed();
    }

    /** @return BelongsTo<Category, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    /**
     * Trashed ones too: splitting a transaction soft-deletes the original.
     *
     * @return BelongsTo<Transaction, $this>
     */
    public function transaction(): BelongsTo
    {
        return $this->belongsTo(Transaction::class)->withTrashed();
    }
}
