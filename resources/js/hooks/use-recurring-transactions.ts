import { index } from '@/actions/App/Http/Controllers/Recurring/RecurringTransactionController';
import { fetchJson } from '@/lib/fetch-json';
import { type RecurringMonthData } from '@/types/recurring';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface RecurringTransactionsState {
    /** The month being looked at, `YYYY-MM`. */
    month: string;
    /** The user's own day, as the server knows it. */
    today: string;
    setMonth: (month: string) => void;
    /** The last answer: another month's until the one asked for arrives. */
    data: RecurringMonthData | null;
    status: 'loading' | 'ready' | 'error';
    reload: () => Promise<void>;
}

/**
 * The recurring transactions of one month at a time, and every date that
 * waits for its amount. Starts on the month of `initialToday`, the server's
 * own reading of the day: the clock here may be on another date.
 */
export function useRecurringTransactions(
    initialToday: string,
): RecurringTransactionsState {
    const [month, setMonth] = useState(() => initialToday.slice(0, 7));
    const [data, setData] = useState<RecurringMonthData | null>(null);
    const [status, setStatus] =
        useState<RecurringTransactionsState['status']>('loading');
    const lastRequest = useRef(0);

    const reload = useCallback(async () => {
        const request = ++lastRequest.current;
        setStatus('loading');

        try {
            const answer = await fetchJson<RecurringMonthData>(
                index.url({ query: { month } }),
            );

            // A slow answer never replaces that of a later request.
            if (request === lastRequest.current) {
                setData(answer);
                setStatus('ready');
            }
        } catch {
            if (request === lastRequest.current) {
                setStatus('error');
            }
        }
    }, [month]);

    useEffect(() => {
        void reload();
    }, [reload]);

    return {
        month,
        today: data?.today ?? initialToday,
        setMonth,
        data,
        status,
        reload,
    };
}
