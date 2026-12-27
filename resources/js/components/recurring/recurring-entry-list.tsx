import { directionColor } from '@/components/recurring/recurring-direction';
import { AmountDisplay } from '@/components/ui/amount-display';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Progress } from '@/components/ui/progress';
import { useLocale } from '@/hooks/use-locale';
import { cn } from '@/lib/utils';
import { type RecurringEntry, type RecurringSeries } from '@/types/recurring';
import { formatDate, formatDateMedium } from '@/utils/date';
import { __ } from '@/utils/i18n';
import { Ellipsis } from 'lucide-react';

/** What can be done with a series, from its rows and the paused list. */
export interface RecurringSeriesActions {
    onEdit: (series: RecurringSeries) => void;
    onDelete: (series: RecurringSeries) => void;
    onTogglePause: (series: RecurringSeries) => void;
}

export function RecurringSeriesMenu({
    series,
    onEdit,
    onDelete,
    onTogglePause,
}: { series: RecurringSeries } & RecurringSeriesActions) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button
                    size="icon"
                    variant="ghost"
                    className="size-8 text-muted-foreground max-md:size-11"
                    aria-label={__('Options for :name', { name: series.name })}
                >
                    <Ellipsis className="size-4" />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => onEdit(series)}>
                    {__('Edit')}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => onTogglePause(series)}>
                    {series.paused ? __('Resume') : __('Pause')}
                </DropdownMenuItem>
                <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onDelete(series)}
                >
                    {__('Delete')}
                </DropdownMenuItem>
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** How much of an installment plan is paid; nothing for any other series. */
function InstallmentProgress({ series }: { series: RecurringSeries }) {
    const locale = useLocale();

    if (
        series.installmentsTotal === null ||
        series.nextInstallment === null ||
        series.lastDueOn === null
    ) {
        return null;
    }

    const paid = series.nextInstallment - 1;
    const percent = Math.round((paid / series.installmentsTotal) * 100);
    const label = __(':paid of :total paid · last one :date', {
        paid,
        total: series.installmentsTotal,
        date: formatDateMedium(series.lastDueOn, locale),
    });

    return (
        <Progress
            value={percent}
            className="mt-2 h-1"
            aria-label={label}
            aria-valuenow={percent}
        />
    );
}

/** What the line under a payment's name says after its date. */
function entryDetail(
    entry: RecurringEntry,
    owner: RecurringSeries | undefined,
    locale: string,
): string | null {
    if (entry.status === 'waiting') {
        return __('Waiting for the amount');
    }

    if (entry.status === 'upcoming' && owner?.installmentsTotal) {
        return (
            owner.lastDueOn &&
            __('last one :date', {
                date: formatDateMedium(owner.lastDueOn, locale),
            })
        );
    }

    return null;
}

/**
 * A payment per item: its name and amount, then its date. The options sit
 * under the amount, so the amounts line up with the panel's edge.
 */
export function RecurringEntryList({
    entries,
    series,
    ...actions
}: {
    entries: RecurringEntry[];
    series: RecurringSeries[];
} & RecurringSeriesActions) {
    const locale = useLocale();

    return (
        <ul
            className="flex flex-col px-4 pt-1 pb-3"
            data-testid="recurring-entries"
        >
            {entries.map((entry) => {
                const owner = series.find(({ id }) => id === entry.seriesId);
                const detail = entryDetail(entry, owner, locale);

                return (
                    <li
                        key={`${entry.seriesId}-${entry.dueOn}`}
                        className="flex flex-col py-2 text-sm"
                    >
                        <span className="flex items-baseline gap-3">
                            <span className="min-w-0 flex-1 truncate font-medium">
                                {entry.name}
                            </span>
                            <AmountDisplay
                                amountInCents={entry.amount}
                                currencyCode={entry.currencyCode}
                                showSign={entry.amount > 0}
                                weight="medium"
                                className={cn(
                                    'tabular-nums',
                                    directionColor(entry.amount),
                                )}
                            />
                        </span>
                        <span className="flex h-5 items-center gap-3">
                            <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
                                {formatDate(entry.dueOn, 'MMM d', locale)}
                                {detail && ` · ${detail}`}
                            </span>
                            {owner && (
                                <span className="-mr-2 max-md:-mr-3.5">
                                    <RecurringSeriesMenu
                                        series={owner}
                                        {...actions}
                                    />
                                </span>
                            )}
                        </span>
                        {owner && entry.status === 'upcoming' && (
                            <InstallmentProgress series={owner} />
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
