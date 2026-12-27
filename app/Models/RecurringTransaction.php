<?php

namespace App\Models;

use App\Enums\ForecastFrequency;
use App\Models\Concerns\BelongsToSpace;
use Carbon\Carbon;
use Database\Factories\RecurringTransactionFactory;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * A salary, subscription, bill or installment plan the user set up once and
 * the app records on each due date.
 *
 * Due dates are counted from `anchor_date`, never from the one before, so a
 * charge on the 31st comes back to the 31st after a shorter month.
 * `next_period` is how many periods after the anchor the next one falls.
 *
 * @property string $id
 * @property string $user_id
 * @property string $account_id
 * @property string|null $category_id
 * @property string $name
 * @property string|null $notes
 * @property int $amount
 * @property string $currency_code
 * @property ForecastFrequency $frequency
 * @property Carbon $anchor_date
 * @property int $next_period
 * @property Carbon|null $ends_on
 * @property int|null $installments_total
 * @property int|null $next_installment
 * @property bool $ask_amount
 * @property Carbon|null $paused_at
 * @property string|null $pause_reason
 */
class RecurringTransaction extends Model
{
    /** @use HasFactory<RecurringTransactionFactory> */
    use BelongsToSpace, HasFactory, HasUuids, SoftDeletes;

    protected $fillable = [
        'user_id',
        'space_id',
        'account_id',
        'category_id',
        'name',
        'notes',
        'amount',
        'currency_code',
        'frequency',
        'anchor_date',
        'next_period',
        'ends_on',
        'installments_total',
        'next_installment',
        'ask_amount',
        'paused_at',
        'pause_reason',
    ];

    /**
     * Mirrors the column defaults, so a series that was just created reads
     * the same before and after a refresh.
     *
     * @var array<string, mixed>
     */
    protected $attributes = [
        'next_period' => 0,
        'ask_amount' => false,
    ];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'frequency' => ForecastFrequency::class,
            'anchor_date' => 'date:Y-m-d',
            'next_period' => 'integer',
            'ends_on' => 'date:Y-m-d',
            'installments_total' => 'integer',
            'next_installment' => 'integer',
            'ask_amount' => 'boolean',
            'paused_at' => 'datetime',
        ];
    }

    /** @return BelongsTo<User, $this> */
    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** @return BelongsTo<Account, $this> */
    public function account(): BelongsTo
    {
        return $this->belongsTo(Account::class);
    }

    /** @return BelongsTo<Category, $this> */
    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    /** @return HasMany<RecurringOccurrence, $this> */
    public function occurrences(): HasMany
    {
        return $this->hasMany(RecurringOccurrence::class);
    }

    public function isPaused(): bool
    {
        return $this->paused_at !== null;
    }

    /**
     * The next due date as `Y-m-d`, or null once the series is over. A pause
     * does not change it.
     */
    public function nextDueOn(): ?string
    {
        if ($this->installments_total !== null && $this->next_installment > $this->installments_total) {
            return null;
        }

        $date = $this->frequency->occurrence($this->anchor_date->toDateString(), $this->next_period);

        if ($date === null || ($this->ends_on !== null && $date > $this->ends_on->toDateString())) {
            return null;
        }

        return $date;
    }

    /**
     * What the transaction of one due date is called: an installment carries
     * its number, "iPhone (4/10)".
     */
    public function entryName(?int $installment): string
    {
        return $installment === null || $this->installments_total === null
            ? $this->name
            : "{$this->name} ({$installment}/{$this->installments_total})";
    }
}
