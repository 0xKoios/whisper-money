import { cn } from '@/lib/utils';
import { __ } from '@/utils/i18n';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';

/**
 * Green for income, red for an expense. Only here: elsewhere in the app an
 * expense is not red, but in the calendar the two must tell apart at a glance.
 */
export function directionColor(amount: number | null): string | undefined {
    if (!amount) {
        return undefined;
    }

    return amount > 0 ? 'text-success' : 'text-destructive';
}

/** Which way the money goes: an arrow in for income, out for an expense. */
export function RecurringDirection({ amount }: { amount: number }) {
    const isIncome = amount > 0;
    const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;

    return (
        <Icon
            className={cn('size-3.5 shrink-0', directionColor(amount))}
            role="img"
            aria-label={isIncome ? __('Income') : __('Expense')}
        />
    );
}
