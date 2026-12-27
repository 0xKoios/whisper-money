import { type SharedData } from '@/types';
import { __ } from '@/utils/i18n';
import { usePage } from '@inertiajs/react';

/** Past nine the navigation reads "9+". */
const MAX_COUNT = 9;

/**
 * How many recurring dates wait for their amount, for the navigation. Null
 * when there are none.
 */
export function useRecurringWaitingCount(): {
    count: string;
    /** The count with what it means, for assistive tech and tooltips. */
    label: string;
} | null {
    const waiting = usePage<SharedData>().props.recurringWaitingCount ?? 0;

    if (waiting === 0) {
        return null;
    }

    const count = waiting > MAX_COUNT ? `${MAX_COUNT}+` : String(waiting);

    return { count, label: __(':count waiting for you', { count }) };
}
