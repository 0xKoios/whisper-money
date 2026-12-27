import {
    store as pause,
    destroy as resume,
} from '@/actions/App/Http/Controllers/Recurring/RecurringPauseController';
import { RecurringDeleteDialog } from '@/components/recurring/recurring-delete-dialog';
import { RecurringFormDialog } from '@/components/recurring/recurring-form-dialog';
import { RecurringMark } from '@/components/recurring/recurring-mark';
import { RecurringPanel } from '@/components/recurring/recurring-panel';
import {
    RecurringWaitingCard,
    RecurringWaitingSkeleton,
} from '@/components/recurring/recurring-waiting-card';
import { Button } from '@/components/ui/button';
import { useRecurringPanelVisibility } from '@/hooks/use-recurring-panel-visibility';
import { useRecurringTransactions } from '@/hooks/use-recurring-transactions';
import { orSayItFailed } from '@/lib/recurring-requests';
import { type SharedData } from '@/types';
import { type Account } from '@/types/account';
import { type Category } from '@/types/category';
import { type RecurringSeries } from '@/types/recurring';
import { type ServerTransaction } from '@/types/transaction';
import { __ } from '@/utils/i18n';
import { router, useHttp, usePage } from '@inertiajs/react';
import { CalendarDays } from 'lucide-react';
import {
    type ReactNode,
    useCallback,
    useEffect,
    useMemo,
    useState,
} from 'react';
import { toast } from 'sonner';

/**
 * Keeps the navigation's count at what the calendar was just told: the count
 * is only asked for again every hour, or when the two differ.
 */
function useWaitingCountInStep(waiting: number | undefined): void {
    const counted = usePage<SharedData>().props.recurringWaitingCount;

    useEffect(() => {
        if (waiting !== undefined && waiting !== counted) {
            router.reload({ only: ['recurringWaitingCount'] });
        }
        // Once per answer: were the two to disagree, asking on would not help.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [waiting]);
}

/**
 * What the transactions page shows of the user's recurring transactions, each
 * piece ready to place, and the row marks. A change made in any of them
 * reloads the calendar and, through `reloadRows`, the list.
 */
export function useRecurringCalendar({
    accounts,
    categories,
    reloadRows,
    otherMarkOf,
    compact,
    today,
}: {
    accounts: Account[];
    categories: Category[];
    reloadRows: () => void;
    /** The mark of a row no recurring transaction recorded. */
    otherMarkOf: (transaction: ServerTransaction) => ReactNode;
    /** An icon button to show the calendar, as the page's are on a phone. */
    compact: boolean;
    today: string;
}) {
    const recurring = useRecurringTransactions(today);
    const [visible, setVisible] = useRecurringPanelVisibility();
    // Showing and hiding takes away the button that did it: the keyboard goes
    // to the one that undoes it.
    const [toggled, setToggled] = useState(false);
    const show = (next: boolean) => {
        setToggled(true);
        setVisible(next);
    };
    const expected = usePage<SharedData>().props.recurringWaitingCount ?? 0;
    const [form, setForm] = useState<{ series: RecurringSeries | null }>();
    const [deleting, setDeleting] = useState<RecurringSeries | null>(null);
    const pauseRequest = useHttp({});
    const { data, reload } = recurring;

    useWaitingCountInStep(data?.waiting.length);

    const refresh = () => {
        void reload();
        reloadRows();
    };

    const togglePause = (series: RecurringSeries) => {
        const options = {
            onSuccess: refresh,
            onError: (errors: Record<string, string>) => {
                toast.error(Object.values(errors)[0]);
            },
        };

        void orSayItFailed(
            series.paused
                ? pauseRequest.delete(resume.url(series.id), options)
                : pauseRequest.post(pause.url(series.id), options),
        );
    };

    // By their content: a new function remounts every cell of the table, and
    // each answer brings a new array of the same ids.
    const recordedKey = data?.recordedTransactionIds.join() ?? '';
    const recordedIds = useMemo(
        () => new Set(recordedKey.split(',')),
        [recordedKey],
    );
    const markOf = useCallback(
        (transaction: ServerTransaction) =>
            recordedIds.has(transaction.id) ? (
                <RecurringMark />
            ) : (
                otherMarkOf(transaction)
            ),
        [recordedIds, otherMarkOf],
    );

    return {
        markOf,
        waitingCard:
            data === null
                ? recurring.status === 'loading' &&
                  expected > 0 && <RecurringWaitingSkeleton count={expected} />
                : data.waiting.length > 0 && (
                      <RecurringWaitingCard
                          waiting={data.waiting}
                          onAnswered={refresh}
                      />
                  ),
        showButton: !visible && (
            <Button
                variant="outline"
                size={compact ? 'icon' : 'default'}
                className={compact ? 'size-11' : undefined}
                aria-label={__('Show calendar')}
                autoFocus={toggled}
                onClick={() => show(true)}
            >
                <CalendarDays className="size-4" aria-hidden />
                {!compact && __('Show calendar')}
            </Button>
        ),
        panel: visible && (
            <RecurringPanel
                recurring={recurring}
                onAdd={() => setForm({ series: null })}
                onEdit={(series) => setForm({ series })}
                onDelete={setDeleting}
                onTogglePause={togglePause}
                onHide={() => show(false)}
                focusOnShow={toggled}
            />
        ),
        dialogs: (
            <>
                <RecurringFormDialog
                    open={form !== undefined}
                    onClose={() => setForm(undefined)}
                    accounts={accounts}
                    categories={categories}
                    series={form?.series ?? null}
                    onSaved={refresh}
                />
                <RecurringDeleteDialog
                    series={deleting}
                    onClose={() => setDeleting(null)}
                    onDeleted={refresh}
                />
            </>
        ),
    };
}
