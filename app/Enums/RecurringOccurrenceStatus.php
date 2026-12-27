<?php

namespace App\Enums;

enum RecurringOccurrenceStatus: string
{
    case Waiting = 'waiting';
    case Recorded = 'recorded';
    case Skipped = 'skipped';
}
