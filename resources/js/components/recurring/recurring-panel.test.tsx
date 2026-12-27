import { useRecurringTransactions } from '@/hooks/use-recurring-transactions';
import {
    recurringEntry,
    recurringMonth,
    recurringSeries,
} from '@/lib/recurring.fixture';
import { type RecurringMonthData } from '@/types/recurring';
import {
    fireEvent,
    render,
    screen,
    waitFor,
    within,
} from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringPanel } from './recurring-panel';

const fetchJson = vi.hoisted(() => vi.fn());

vi.mock('@/lib/fetch-json', () => ({ fetchJson }));
vi.mock('@/hooks/use-locale', () => ({ useLocale: () => 'en-GB' }));
vi.mock('@/components/ui/amount-display', () => ({
    AmountDisplay: ({
        amountInCents,
        className,
    }: {
        amountInCents: number;
        className?: string;
    }) => <span className={className}>{amountInCents}</span>,
}));

const actions = {
    onAdd: vi.fn(),
    onEdit: vi.fn(),
    onDelete: vi.fn(),
    onTogglePause: vi.fn(),
    onHide: vi.fn(),
};

function Panel() {
    return (
        <RecurringPanel
            recurring={useRecurringTransactions('2027-01-15')}
            {...actions}
        />
    );
}

function answerWith(...months: RecurringMonthData[]) {
    fetchJson.mockImplementation((url: string) =>
        Promise.resolve(
            months.find((data) => url.endsWith(`month=${data.month}`)),
        ),
    );
}

const list = () => screen.getByTestId('recurring-entries');
const press = (name: string | RegExp) =>
    fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    vi.clearAllMocks();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('RecurringPanel', () => {
    it('opens on this month with what is still to come', async () => {
        answerWith(
            recurringMonth({
                entries: [
                    recurringEntry({
                        name: 'Netflix',
                        dueOn: '2027-01-15',
                        status: 'recorded',
                    }),
                    recurringEntry(),
                ],
            }),
        );
        render(<Panel />);

        expect(await screen.findByText('Spotify')).toBeInTheDocument();
        expect(screen.getByText('January 2027')).toBeInTheDocument();
        expect(screen.getByText('Still to come this month')).toBeVisible();
        expect(within(list()).queryByText('Netflix')).toBeNull();
        expect(screen.queryByRole('button', { name: 'Today' })).toBeNull();
    });

    it('goes to other months and back', async () => {
        answerWith(
            recurringMonth({ entries: [recurringEntry()] }),
            recurringMonth({
                month: '2027-02',
                entries: [
                    recurringEntry({ name: 'Rent', dueOn: '2027-02-01' }),
                ],
            }),
            recurringMonth({
                month: '2026-12',
                entries: [
                    recurringEntry({
                        name: 'Old rent',
                        dueOn: '2026-12-01',
                        status: 'recorded',
                    }),
                ],
            }),
        );
        render(<Panel />);
        await screen.findByText('Spotify');

        press('Next month');
        expect(await screen.findByText('Rent')).toBeInTheDocument();
        expect(screen.getByText('February 2027')).toBeInTheDocument();
        expect(screen.getByText('Planned')).toBeInTheDocument();
        expect(screen.queryByText('Spotify')).toBeNull();

        press('Today');
        expect(await screen.findByText('Spotify')).toBeInTheDocument();

        press('Previous month');
        expect(await screen.findByText('Old rent')).toBeInTheDocument();
        expect(screen.getByText('Recorded')).toBeInTheDocument();
    });

    it('lists one day while it is chosen', async () => {
        answerWith(
            recurringMonth({
                entries: [
                    recurringEntry({
                        name: 'iPhone (4/10)',
                        dueOn: '2027-01-05',
                        status: 'recorded',
                    }),
                    recurringEntry(),
                ],
            }),
        );
        render(<Panel />);
        await screen.findByText('Spotify');

        press('5 January, 1 recurring');
        const day = screen.getByRole('button', {
            name: '5 January, 1 recurring',
        });
        expect(day).toHaveAttribute('aria-pressed', 'true');
        expect(within(list()).getByText('iPhone (4/10)')).toBeInTheDocument();
        expect(within(list()).queryByText('Spotify')).toBeNull();

        fireEvent.click(day);
        expect(within(list()).getByText('Spotify')).toBeInTheDocument();

        press('6 January');
        expect(screen.getByText('Nothing recurring here.')).toBeInTheDocument();
    });

    it('adds up income and expenses, or says it cannot', async () => {
        answerWith(
            recurringMonth({ totals: { income: 3000000, expenses: null } }),
        );
        render(<Panel />);

        expect(await screen.findByText('3000000')).toBeInTheDocument();
        expect(screen.getByTestId('recurring-expenses')).toHaveTextContent('—');
    });

    it('shows how far an installment plan is', async () => {
        const phone = recurringSeries({
            id: 'phone',
            name: 'iPhone',
            installmentsTotal: 10,
            nextInstallment: 5,
            lastDueOn: '2027-07-05',
        });
        answerWith(
            recurringMonth({
                series: [phone],
                entries: [
                    recurringEntry({
                        seriesId: 'phone',
                        name: 'iPhone (5/10)',
                    }),
                ],
            }),
        );
        render(<Panel />);

        expect(
            await screen.findByText(/· last one 5 Jul 2027$/),
        ).toBeInTheDocument();
        const progress = screen.getByRole('progressbar', {
            name: '4 of 10 paid · last one 5 Jul 2027',
        });
        expect(progress).toHaveAttribute('aria-valuenow', '40');
    });

    it('manages a series from its row', async () => {
        const series = recurringSeries();
        answerWith(
            recurringMonth({ series: [series], entries: [recurringEntry()] }),
        );
        render(<Panel />);
        await screen.findByText('Spotify');

        for (const [item, handler] of [
            ['Edit', actions.onEdit],
            ['Pause', actions.onTogglePause],
            ['Delete', actions.onDelete],
        ] as const) {
            fireEvent.keyDown(
                screen.getByRole('button', { name: 'Options for Spotify' }),
                { key: 'Enter' },
            );
            fireEvent.click(
                await screen.findByRole('menuitem', { name: item }),
            );
            expect(handler).toHaveBeenCalledWith(series);
            await waitFor(() =>
                expect(screen.queryByRole('menuitem')).toBeNull(),
            );
        }
    });

    it('keeps paused series at hand, and says why one stopped by itself', async () => {
        const gym = recurringSeries({
            id: 'gym',
            name: 'Gym',
            paused: true,
            pauseReason: 'account_unavailable',
        });
        answerWith(recurringMonth({ series: [gym] }));
        render(<Panel />);

        expect(await screen.findByText('Paused (1)')).toBeInTheDocument();
        expect(
            screen.getByText('Its account no longer takes new transactions.'),
        ).toBeInTheDocument();
        press('Resume');
        expect(actions.onTogglePause).toHaveBeenCalledWith(gym);
    });

    it('does not let a slow answer replace a newer one', async () => {
        const answers: Record<string, (data: RecurringMonthData) => void> = {};
        fetchJson.mockImplementation(
            (url: string) =>
                new Promise((resolve) => {
                    answers[url.split('month=')[1]] = resolve;
                }),
        );
        render(<Panel />);
        press('Next month');
        await waitFor(() => expect(answers['2027-02']).toBeDefined());

        answers['2027-02'](
            recurringMonth({
                month: '2027-02',
                entries: [
                    recurringEntry({ name: 'Rent', dueOn: '2027-02-01' }),
                ],
            }),
        );
        await screen.findByText('Rent');
        answers['2027-01'](recurringMonth({ entries: [recurringEntry()] }));
        await Promise.resolve();

        expect(screen.getByText('Rent')).toBeInTheDocument();
        expect(screen.queryByText('Spotify')).toBeNull();
    });

    it('says when it could not load, and tries again', async () => {
        fetchJson.mockRejectedValueOnce(new Error('offline'));
        render(<Panel />);
        expect(
            await screen.findByText('Could not load recurring transactions.'),
        ).toBeInTheDocument();

        answerWith(recurringMonth({ entries: [recurringEntry()] }));
        press('Try again');

        expect(await screen.findByText('Spotify')).toBeInTheDocument();
    });

    it('adds and hides', async () => {
        answerWith(recurringMonth());
        render(<Panel />);

        press('Add recurring');
        press('Hide calendar');

        expect(actions.onAdd).toHaveBeenCalled();
        expect(actions.onHide).toHaveBeenCalled();
        await screen.findByText('Nothing recurring here.');
    });

    it('goes by the day it is given, not by this clock', () => {
        vi.setSystemTime(new Date(2027, 1, 1, 0, 30));
        fetchJson.mockReturnValue(new Promise(() => {}));
        render(<Panel />);

        expect(
            screen.getByRole('heading', { name: 'January 2027' }),
        ).toBeInTheDocument();
        expect(
            screen.getByRole('button', { name: '15 January' }),
        ).toHaveAttribute('aria-current', 'date');
    });

    it('draws expenses in red and income in green', async () => {
        answerWith(
            recurringMonth({
                month: '2027-01',
                totals: { income: 4500000, expenses: -751948 },
                entries: [recurringEntry({ amount: -41900 })],
            }),
        );
        render(<Panel />);

        expect(await screen.findByText('-751948')).toHaveClass(
            'text-destructive',
        );
        expect(screen.getByText('4500000')).toHaveClass('text-success');
        expect(within(list()).getByText('-41900')).toHaveClass(
            'text-destructive',
        );
    });

    it('draws one dot for each kind of payment on a day', async () => {
        const on = { dueOn: '2027-01-20' };
        answerWith(
            recurringMonth({
                entries: [
                    recurringEntry({ ...on, seriesId: 'a', amount: -100 }),
                    recurringEntry({ ...on, seriesId: 'b', amount: -200 }),
                    recurringEntry({
                        ...on,
                        seriesId: 'c',
                        id: 'c',
                        status: 'waiting',
                    }),
                    recurringEntry({ ...on, seriesId: 'd', amount: 300 }),
                ],
            }),
        );
        render(<Panel />);

        const day = await screen.findByRole('button', {
            name: '20 January, 4 recurring',
        });
        const kinds = [...day.querySelectorAll('[data-kind]')].map((dot) =>
            dot.getAttribute('data-kind'),
        );
        expect(kinds).toEqual(['waiting', 'income', 'expense']);
    });
});
