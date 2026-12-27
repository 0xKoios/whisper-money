import {
    type RecurringEntry,
    type RecurringMonthData,
    type RecurringSeries,
} from '@/types/recurring';

export function recurringEntry(
    overrides: Partial<RecurringEntry> = {},
): RecurringEntry {
    return {
        id: null,
        seriesId: 'spotify',
        name: 'Spotify',
        dueOn: '2027-01-20',
        amount: -13900,
        currencyCode: 'THB',
        status: 'upcoming',
        categoryName: 'Online services',
        ...overrides,
    };
}

export function recurringSeries(
    overrides: Partial<RecurringSeries> = {},
): RecurringSeries {
    return {
        id: 'spotify',
        name: 'Spotify',
        notes: null,
        amount: -13900,
        currencyCode: 'THB',
        accountId: 'card',
        categoryId: null,
        categoryName: null,
        frequency: 'monthly',
        nextDueOn: '2027-01-20',
        endsOn: null,
        installmentsTotal: null,
        nextInstallment: null,
        lastDueOn: null,
        askAmount: false,
        paused: false,
        pauseReason: null,
        ...overrides,
    };
}

export function recurringMonth(
    overrides: Partial<RecurringMonthData> = {},
): RecurringMonthData {
    return {
        month: '2027-01',
        today: '2027-01-15',
        currencyCode: 'THB',
        totals: { income: 0, expenses: 0 },
        entries: [],
        waiting: [],
        series: [],
        recordedTransactionIds: [],
        ...overrides,
    };
}
