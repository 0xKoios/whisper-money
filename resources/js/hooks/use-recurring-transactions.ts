import { index } from '@/actions/App/Http/Controllers/Recurring/RecurringTransactionController';
import { fetchJson } from '@/lib/fetch-json';
import { type RecurringMonthData } from '@/types/recurring';
import { todayDateString } from '@/utils/date';
import { useCallback, useEffect, useRef, useState } from 'react';

export interface RecurringTransactionsState {
    /** The month being looked at, `YYYY-MM`. */
    month: string;
    setMonth: (month: string) => void;
    /** The last answer: another month's until the one asked for arrives. */
    data: RecurringMonthData | null;
    status: 'loading' | 'ready' | 'error';
    reload: () => Promise<void>;
}

/**
 * The recurring transactions of one month at a time, and every date that
 * waits for its amount.
 */
export function useRecurringTransactions(): RecurringTransactionsState {
    const [month, setMonth] = useState(() => todayDateString().slice(0, 7));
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

    return { month, setMonth, data, status, reload };
}
