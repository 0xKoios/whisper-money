<?php

namespace App\Policies;

use App\Policies\Concerns\HandlesUserOwnership;

class RecurringTransactionPolicy
{
    use HandlesUserOwnership;
}
