<?php

namespace App\Console\Commands;

use App\Models\RecurringTransaction;
use App\Services\Recurring\RecurringRecorder;
use Illuminate\Console\Command;
use Throwable;

class RecordRecurringTransactions extends Command
{
    protected $signature = 'recurring:record';

    protected $description = 'Record the recurring transactions that are due, including any missed while the app was off';

    public function handle(RecurringRecorder $recorder): int
    {
        $handled = 0;
        $series = RecurringTransaction::query()->whereNull('paused_at')->whereHas('user')->lazyById();

        foreach ($series as $recurring) {
            try {
                $handled += $recorder->recordDue($recurring);
            } catch (Throwable $exception) {
                // One that fails is tried again next hour; the rest go on.
                report($exception);
            }
        }

        $this->info("Handled {$handled} due dates");

        return Command::SUCCESS;
    }
}
