import { cn } from '@/lib/utils';
import { __ } from '@/utils/i18n';
import { ArrowDownLeft, ArrowUpRight } from 'lucide-react';

/** Which way the money goes: an arrow in for income, out for an expense. */
export function RecurringDirection({ amount }: { amount: number }) {
    const isIncome = amount > 0;
    const Icon = isIncome ? ArrowDownLeft : ArrowUpRight;

    return (
        <Icon
            className={cn(
                'size-3.5 shrink-0',
                isIncome ? 'text-success' : 'text-muted-foreground',
            )}
            role="img"
            aria-label={isIncome ? __('Income') : __('Expense')}
        />
    );
}
