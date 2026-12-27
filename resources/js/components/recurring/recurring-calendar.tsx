import { useLocale } from '@/hooks/use-locale';
import { monthDays } from '@/lib/recurring-calendar';
import { cn } from '@/lib/utils';
import { type RecurringEntry } from '@/types/recurring';
import { formatDate } from '@/utils/date';
import { __ } from '@/utils/i18n';

/** Any Monday, to name the week's days from. */
const A_MONDAY = 4;

const DOTS = {
    // A ring: its orange alone is too close to the red.
    waiting: 'size-2 border-[1.5px] border-warning',
    income: 'size-1.5 bg-success',
    expense: 'size-1.5 bg-destructive',
};

type DotKind = keyof typeof DOTS;

function dotKind(entry: RecurringEntry): DotKind {
    if (entry.status === 'waiting') {
        return 'waiting';
    }

    return entry.amount > 0 ? 'income' : 'expense';
}

/** The kinds of payment due on a day, always in the same order. */
function dotKinds(due: RecurringEntry[]): DotKind[] {
    const kinds = new Set(due.map(dotKind));

    return (Object.keys(DOTS) as DotKind[]).filter((kind) => kinds.has(kind));
}

/**
 * The month as a small calendar: a dot on each day
 * for every kind of payment due on it. Choosing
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
                            'flex h-11 cursor-pointer flex-col items-center justify-center gap-0.5 rounded-md text-sm leading-none tabular-nums outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 xl:h-9',
                            due.length > 0
                                ? 'bg-muted/60 font-medium'
                                : 'text-muted-foreground',
                            date === today && 'border border-foreground',
                            isSelected &&
                                'bg-primary text-primary-foreground hover:bg-primary',
                        )}
                    >
                        {Number(date.slice(-2))}
                        <span className="flex h-2 items-center gap-0.5">
                            {dotKinds(due).map((kind) => (
                                <span
                                    key={kind}
                                    data-kind={kind}
                                    className={cn('rounded-full', DOTS[kind])}
                                />
                            ))}
                        </span>
                    </button>
                );
            })}
        </div>
    );
}
