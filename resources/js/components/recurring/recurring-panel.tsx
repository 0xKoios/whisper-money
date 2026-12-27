import { RecurringCalendar } from '@/components/recurring/recurring-calendar';
import {
    directionColor,
    RecurringDirection,
} from '@/components/recurring/recurring-direction';
import {
    RecurringEntryList,
    type RecurringSeriesActions,
    RecurringSeriesMenu,
} from '@/components/recurring/recurring-entry-list';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Button } from '@/components/ui/button';
import {
    EmptyState,
    EmptyStateContent,
    EmptyStateDescription,
} from '@/components/ui/empty-state';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/hooks/use-locale';
import { type RecurringTransactionsState } from '@/hooks/use-recurring-transactions';
import { shiftMonth } from '@/lib/recurring-calendar';
import { cn } from '@/lib/utils';
import {
    type RecurringMonthData,
    type RecurringSeries,
} from '@/types/recurring';
import { formatDate, formatMonthYear, toLocalDate } from '@/utils/date';
import { __ } from '@/utils/i18n';
import { ChevronLeft, ChevronRight, PanelRightClose, Plus } from 'lucide-react';
import { useState } from 'react';

function Total({
    amount,
    currencyCode,
    direction,
}: {
    amount: number | null;
    currencyCode: string;
    direction: 'income' | 'expenses';
}) {
    const isIncome = direction === 'income';

    return (
        <div
            className="flex min-w-0 flex-col gap-0.5 px-4 py-3"
            data-testid={`recurring-${direction}`}
        >
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <RecurringDirection amount={isIncome ? 1 : -1} />
                {isIncome ? __('Income') : __('Expenses')}
            </span>
            {amount === null ? (
                <span className="font-semibold">—</span>
            ) : (
                <AmountDisplay
                    amountInCents={amount}
                    currencyCode={currencyCode}
                    showSign={amount > 0}
                    weight="semibold"
                    className={cn('tabular-nums', directionColor(amount))}
                />
            )}
        </div>
    );
}

function PausedSeries({
    series,
    ...actions
}: { series: RecurringSeries[] } & RecurringSeriesActions) {
    if (series.length === 0) {
        return null;
    }

    return (
        <section className="border-t">
            <h3 className="px-4 pt-3 text-xs font-medium text-muted-foreground">
                {__('Paused (:count)', { count: series.length })}
            </h3>
            <ul className="flex flex-col pb-2">
                {series.map((paused) => (
                    <li
                        key={paused.id}
                        className="flex items-center gap-2 py-1.5 pr-2 pl-4 text-sm"
                    >
                        <span className="flex min-w-0 flex-1 flex-col">
                            <span className="truncate text-muted-foreground">
                                {paused.name}
                            </span>
                            {paused.pauseReason === 'account_unavailable' && (
                                <span className="text-xs text-warning">
                                    {__(
                                        'Its account no longer takes new transactions.',
                                    )}
                                </span>
                            )}
                        </span>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => actions.onTogglePause(paused)}
                        >
                            {__('Resume')}
                        </Button>
                        <RecurringSeriesMenu series={paused} {...actions} />
                    </li>
                ))}
            </ul>
        </section>
    );
}

/** The list under the calendar: one day, or what the month is looked at for. */
function MonthEntries({
    data,
    selected,
    ...actions
}: {
    data: RecurringMonthData;
    selected: string | null;
} & RecurringSeriesActions) {
    const locale = useLocale();
    const thisMonth = data.today.slice(0, 7);
    let heading = __('Still to come this month');

    if (selected !== null) {
        heading = formatDate(selected, 'd MMMM', locale);
    } else if (data.month !== thisMonth) {
        heading = data.month > thisMonth ? __('Planned') : __('Recorded');
    }

    const entries = data.entries.filter((entry) =>
        selected === null
            ? data.month < thisMonth || entry.status === 'upcoming'
            : entry.dueOn === selected,
    );

    return (
        <section>
            <h3 className="px-4 pt-3 text-xs font-medium text-muted-foreground">
                {heading}
            </h3>
            {entries.length === 0 ? (
                <p className="px-4 pt-1 pb-3 text-sm text-muted-foreground">
                    {__('Nothing recurring here.')}
                </p>
            ) : (
                <RecurringEntryList
                    entries={entries}
                    series={data.series}
                    {...actions}
                />
            )}
        </section>
    );
}

/**
 * What repeats, beside the transactions: a month's calendar with its totals,
 * what is still to come and what is paused.
 */
export function RecurringPanel({
    recurring,
    onAdd,
    onHide,
    focusOnShow,
    ...actions
}: {
    recurring: RecurringTransactionsState;
    onAdd: () => void;
    onHide: () => void;
    /** Moves the keyboard here, when it was the user who showed the panel. */
    focusOnShow?: boolean;
} & RecurringSeriesActions) {
    const { month, today, setMonth, data, status, reload } = recurring;
    const locale = useLocale();
    const [selected, setSelected] = useState<string | null>(null);
    const thisMonth = today.slice(0, 7);
    // Another month's payments are never drawn under this one's name.
    const shown = data?.month === month ? data : null;

    const goTo = (target: string) => {
        setMonth(target);
        setSelected(null);
    };

    return (
        // Not a Card: its hover glow would set this apart from the list beside it.
        <div
            className="flex flex-col rounded-xl border bg-card text-card-foreground"
            data-test="recurring-panel"
        >
            <div className="flex items-center gap-1 border-b py-2 pr-2 pl-4">
                <h2 className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {formatMonthYear(toLocalDate(`${month}-01`), locale)}
                </h2>
                {month !== thisMonth && (
                    <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => goTo(thisMonth)}
                    >
                        {__('Today')}
                    </Button>
                )}
                <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 max-md:size-11"
                    aria-label={__('Previous month')}
                    onClick={() => goTo(shiftMonth(month, -1))}
                >
                    <ChevronLeft className="size-4" />
                </Button>
                <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 max-md:size-11"
                    aria-label={__('Next month')}
                    onClick={() => goTo(shiftMonth(month, 1))}
                >
                    <ChevronRight className="size-4" />
                </Button>
                <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 max-md:size-11"
                    aria-label={__('Hide calendar')}
                    autoFocus={focusOnShow}
                    onClick={onHide}
                >
                    <PanelRightClose className="size-4" />
                </Button>
            </div>

            <RecurringCalendar
                month={month}
                today={today}
                entries={shown?.entries ?? []}
                selected={selected}
                onSelect={setSelected}
            />

            {status === 'error' && (
                <EmptyState size="inline" className="border-t p-4">
                    <EmptyStateDescription>
                        {__('Could not load recurring transactions.')}
                    </EmptyStateDescription>
                    <EmptyStateContent>
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void reload()}
                        >
                            {__('Try again')}
                        </Button>
                    </EmptyStateContent>
                </EmptyState>
            )}
            {status !== 'error' && shown === null && (
                <div className="flex flex-col gap-3 border-t p-4">
                    <Skeleton className="h-10 w-full" />
                    <Skeleton className="h-10 w-full" />
                </div>
            )}
            {status !== 'error' && shown !== null && (
                <>
                    <div className="grid grid-cols-2 divide-x border-y text-sm">
                        <Total
                            amount={shown.totals.income}
                            currencyCode={shown.currencyCode}
                            direction="income"
                        />
                        <Total
                            amount={shown.totals.expenses}
                            currencyCode={shown.currencyCode}
                            direction="expenses"
                        />
                    </div>
                    <MonthEntries
                        data={shown}
                        selected={selected}
                        {...actions}
                    />
                    <PausedSeries
                        series={shown.series.filter(({ paused }) => paused)}
                        {...actions}
                    />
                </>
            )}

            <div className="border-t p-2">
                <Button
                    variant="ghost"
                    className="w-full justify-start"
                    onClick={onAdd}
                >
                    <Plus className="size-4" />
                    {__('Add recurring')}
                </Button>
            </div>
        </div>
    );
}
