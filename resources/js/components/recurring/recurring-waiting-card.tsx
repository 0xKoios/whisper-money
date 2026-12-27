import {
    confirm,
    skip,
} from '@/actions/App/Http/Controllers/Recurring/RecurringOccurrenceController';
import { AmountInput } from '@/components/ui/amount-input';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { useLocale } from '@/hooks/use-locale';
import { PHONE_INSET } from '@/lib/compact-list-style';
import { orSayItFailed } from '@/lib/recurring-requests';
import { cn } from '@/lib/utils';
import { type RecurringEntry } from '@/types/recurring';
import { formatDateMedium } from '@/utils/date';
import { __ } from '@/utils/i18n';
import { useHttp } from '@inertiajs/react';
import { useId, useRef } from 'react';
import { toast } from 'sonner';

/** As the card draws them on a desktop, borders included. */
const HEADING_HEIGHT = 42;
const ROW_HEIGHT = 63;

function WaitingRow({
    entry,
    occurrenceId,
    onAnswered,
}: {
    entry: RecurringEntry;
    occurrenceId: string;
    onAnswered: () => void;
}) {
    const locale = useLocale();
    const amountId = useId();
    const { data, setData, post, processing, wasSuccessful } = useHttp({
        amount: Math.abs(entry.amount),
    });
    // Once answered it is on its way out of the list.
    const isBusy = processing || wasSuccessful;

    const dueOn = formatDateMedium(entry.dueOn, locale);

    const answer = (url: string, done: string) =>
        void orSayItFailed(
            post(url, {
                onSuccess: () => {
                    toast.success(done);
                    onAnswered();
                },
                // Answered in another tab, or its account is gone: what is
                // listed here is out of date.
                onError: (errors: Record<string, string>) => {
                    toast.error(errors.occurrence ?? errors.amount);
                    onAnswered();
                },
            }),
        );

    return (
        <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 @lg:flex-nowrap">
            <div className="flex min-w-0 flex-col gap-0.5 text-sm @lg:flex-1">
                <span className="truncate font-medium">{entry.name}</span>
                <span className="text-xs text-foreground/70">
                    {__('Due :date', { date: dueOn })}
                </span>
            </div>
            <form
                className="flex flex-wrap items-center gap-2 @lg:shrink-0"
                onSubmit={(event) => {
                    event.preventDefault();
                    answer(
                        confirm.url(occurrenceId),
                        __('Recorded :name', { name: entry.name }),
                    );
                }}
            >
                <Label htmlFor={amountId} className="sr-only">
                    {__('Amount of :name', { name: entry.name })}
                </Label>
                <div className="w-36">
                    <AmountInput
                        id={amountId}
                        value={data.amount}
                        onChange={(amount) => setData('amount', amount)}
                        currencyCode={entry.currencyCode}
                        disabled={isBusy}
                        className="bg-background"
                        commitOnChange
                    />
                </div>
                <Button
                    type="submit"
                    size="sm"
                    className="max-md:h-11"
                    disabled={isBusy || data.amount <= 0}
                >
                    {__('Confirm')}
                </Button>
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="max-md:h-11"
                    disabled={isBusy}
                    onClick={() =>
                        answer(
                            skip.url(occurrenceId),
                            __('Skipped :name, due :date', {
                                name: entry.name,
                                date: dueOn,
                            }),
                        )
                    }
                >
                    {__('Skip this one')}
                </Button>
            </form>
        </li>
    );
}

/** Holds the card's place until what waits is known. */
export function RecurringWaitingSkeleton({ count }: { count: number }) {
    return (
        <Skeleton
            className={cn('rounded-xl', PHONE_INSET)}
            style={{ height: HEADING_HEIGHT + count * ROW_HEIGHT }}
        />
    );
}

/**
 * The due dates that wait for their amount, oldest first. They stay here,
 * and out of every figure, until they are confirmed or skipped.
 */
export function RecurringWaitingCard({
    waiting,
    onAnswered,
}: {
    waiting: RecurringEntry[];
    onAnswered: () => void;
}) {
    const heading = useRef<HTMLHeadingElement>(null);

    if (waiting.length === 0) {
        return null;
    }

    return (
        <section
            className={cn(
                '@container overflow-hidden rounded-xl border border-warning/50 bg-warning/10',
                PHONE_INSET,
            )}
            data-test="recurring-waiting"
        >
            <h2
                ref={heading}
                tabIndex={-1}
                className="flex flex-wrap items-baseline gap-x-2 border-b border-warning/30 px-4 py-2.5 text-sm outline-none"
            >
                <span className="font-semibold">
                    {__(':count waiting for you', { count: waiting.length })}
                </span>
                <span className="text-foreground/70">
                    {__('Not counted in your balance or spending yet')}
                </span>
            </h2>
            <ul className="divide-y divide-warning/30">
                {waiting.map(
                    (entry) =>
                        entry.id && (
                            <WaitingRow
                                key={entry.id}
                                entry={entry}
                                occurrenceId={entry.id}
                                onAnswered={() => {
                                    // The answered row goes away with the
                                    // button the keyboard was on.
                                    heading.current?.focus();
                                    onAnswered();
                                }}
                            />
                        ),
                )}
            </ul>
        </section>
    );
}
