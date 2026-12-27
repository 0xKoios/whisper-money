import { type ForecastFrequency } from '@/lib/forecast/types';

/** One due date in the calendar: recorded, waiting for its amount, or planned. */
export interface RecurringEntry {
    /** The occurrence to confirm or skip; null while it is only planned. */
    id: string | null;
    seriesId: string;
    name: string;
    /** `YYYY-MM-DD` */
    dueOn: string;
    /** Signed, in minor units. */
    amount: number;
    currencyCode: string;
    status: 'waiting' | 'recorded' | 'upcoming';
    categoryName: string | null;
}

/** Something the user set up to repeat, still running or paused. */
export interface RecurringSeries {
    id: string;
    name: string;
    notes: string | null;
    amount: number;
    currencyCode: string;
    accountId: string;
    categoryId: string | null;
    categoryName: string | null;
    frequency: Exclude<ForecastFrequency, 'once'>;
    nextDueOn: string;
    endsOn: string | null;
    installmentsTotal: number | null;
    nextInstallment: number | null;
    /** The date of the last installment. */
    lastDueOn: string | null;
    askAmount: boolean;
    paused: boolean;
    pauseReason: 'account_unavailable' | null;
}

export interface RecurringMonthData {
    /** `YYYY-MM` */
    month: string;
    today: string;
    currencyCode: string;
    /** Null when an amount has no exchange rate to add it up with. */
    totals: { income: number | null; expenses: number | null };
    entries: RecurringEntry[];
    /** Every date waiting for its amount, whatever its month, oldest first. */
    waiting: RecurringEntry[];
    series: RecurringSeries[];
    recordedTransactionIds: string[];
}
