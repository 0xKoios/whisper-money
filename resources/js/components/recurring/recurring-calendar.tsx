import { useLocale } from '@/hooks/use-locale';
import { monthDays } from '@/lib/recurring-calendar';
import { cn } from '@/lib/utils';
import { type RecurringEntry } from '@/types/recurring';
import { formatDate } from '@/utils/date';
import { __ } from '@/utils/i18n';

/** Any Monday, to name the week's days from. */
const A_MONDAY = 4;

function dotColor(entry: RecurringEntry): string {
    if (entry.status === 'waiting') {
        return 'bg-warning';
    }

    return entry.amount > 0 ? 'bg-success' : 'bg-destructive';
}

/**
 * The month as a small calendar: a dot for each payment on its day. Choosing
 * a day lists it, choosing it again goes back.
 */
export function RecurringCalendar({
    month,
    today,
    entries,
    selected,
    onSelect,
}: {
    month: string;
    today: string;
    entries: RecurringEntry[];
    selected: string | null;
    onSelect: (date: string | null) => void;
}) {
    const locale = useLocale();
    const byDay = Map.groupBy(entries, (entry) => entry.dueOn);

    return (
        <div className="grid grid-cols-7 gap-1 p-3">
            {Array.from({ length: 7 }, (_, index) => (
                <span
                    key={index}
                    className="text-center text-xs text-muted-foreground"
                    aria-hidden="true"
                >
                    {new Intl.DateTimeFormat(locale, {
                        weekday: 'narrow',
                    }).format(new Date(2027, 0, A_MONDAY + index))}
                </span>
            ))}
            {monthDays(month).map(({ date, column }) => {
                const due = byDay.get(date) ?? [];
                const isSelected = selected === date;
                const name = formatDate(date, 'd MMMM', locale);

                return (
                    <button
                        key={date}
                        type="button"
                        style={{ gridColumnStart: column }}
                        aria-pressed={isSelected}
                        aria-current={date === today ? 'date' : undefined}
                        aria-label={
                            due.length > 0
                                ? __(':date, :count recurring', {
                                      date: name,
                                      count: due.length,
                                  })
                                : name
                        }
                        onClick={() => onSelect(isSelected ? null : date)}
                        className={cn(
                            'flex h-11 cursor-pointer flex-col items-center justify-center gap-1 rounded-md text-sm tabular-nums outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50',
                            due.length > 0
                                ? 'bg-muted/60 font-medium'
                                : 'text-muted-foreground',
                            date === today && 'border border-foreground',
                            isSelected &&
                                'bg-primary text-primary-foreground hover:bg-primary',
                        )}
                    >
                        {Number(date.slice(-2))}
                        <span className="flex h-1.5 max-w-full gap-0.5 overflow-hidden">
                            {due.map((entry) => (
                                <span
                                    key={`${entry.seriesId}-${entry.id}`}
                                    className={cn(
                                        'size-1.5 shrink-0 rounded-full',
                                        dotColor(entry),
                                    )}
                                />
                            ))}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
