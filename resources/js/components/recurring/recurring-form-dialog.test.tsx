import { recurringSeries } from '@/lib/recurring.fixture';
import { heldUseHttp, type SentRequest } from '@/lib/use-http-requests.fixture';
import { type Account } from '@/types/account';
import { type RecurringSeries } from '@/types/recurring';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringFormDialog } from './recurring-form-dialog';

const sent = vi.hoisted((): SentRequest[] => []);

vi.mock('@inertiajs/react', () => ({
    useHttp: (initial: Record<string, unknown>) => heldUseHttp(sent)(initial),
    router: { on: () => () => {} },
}));
vi.mock('@/hooks/use-locale', () => ({ useLocale: () => 'en-GB' }));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));
vi.mock('@/components/transactions/category-select', () => ({
    CategorySelect: () => <div />,
}));

const account = (overrides: Partial<Account>) =>
    ({
        id: 'card',
        name: 'Card',
        type: 'credit_card',
        currency_code: 'THB',
        banking_connection_id: null,
        archived_at: null,
        ...overrides,
    }) as Account;

const accounts = [
    account({ id: 'archived', name: 'Old', archived_at: '2026-01-01' }),
    account({
        id: 'connected',
        name: 'Bank',
        type: 'checking',
        banking_connection_id: 'x',
    }),
    account({ id: 'fund', name: 'Fund', type: 'investment' }),
    account({}),
];

const onClose = vi.fn();
const onSaved = vi.fn();

function openForm(series: RecurringSeries | null = null, from = accounts) {
    render(
        <RecurringFormDialog
            open
            onClose={onClose}
            accounts={from}
            categories={[]}
            series={series}
            onSaved={onSaved}
        />,
    );
}

const fill = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
const save = () =>
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));

beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 15, 12));
    sent.length = 0;
    vi.clearAllMocks();
});

afterEach(() => {
    vi.useRealTimers();
});

describe('RecurringFormDialog', () => {
    it('sets up a monthly expense on the only account it can use', async () => {
        openForm();
        fill('Name', 'Netflix');
        fill('Amount', '419');
        fill('First date', '2027-01-20');
        save();

        expect(sent[0]).toMatchObject({
            method: 'post',
            url: '/recurring-transactions',
            data: {
                type: 'expense',
                name: 'Netflix',
                amount: 41900,
                account_id: 'card',
                category_id: null,
                frequency: 'monthly',
                next_due_on: '2027-01-20',
                ends: 'never',
                ask_amount: false,
            },
        });
        await sent[0].succeed();
        expect(onSaved).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('takes no date before today', () => {
        openForm();

        expect(screen.getByLabelText('First date')).toHaveAttribute(
            'min',
            '2027-01-15',
        );
    });

    it('takes an installment plan part way', () => {
        openForm();
        expect(screen.queryByLabelText('Installments in total')).toBeNull();
        fill('Name', 'iPhone');
        fill('Amount', '3000');
        fireEvent.click(
            screen.getByRole('radio', {
                name: 'After a number of installments',
            }),
        );
        fill('Installments in total', '10');
        fill('Next one to pay', '4');

        expect(
            screen.getByText('Starts at 4 of 10. Earlier ones are not added.'),
        ).toBeInTheDocument();
        save();
        expect(sent[0].data).toMatchObject({
            ends: 'installments',
            installments_total: 10,
            next_installment: 4,
        });
    });

    it('asks for an end date only when it ends on one', () => {
        openForm();
        expect(screen.queryByLabelText('End date')).toBeNull();
        fireEvent.click(screen.getByRole('radio', { name: 'On a date' }));

        expect(screen.getByLabelText('End date')).toBeInTheDocument();
    });

    it('can ask for the amount each time, and be income', () => {
        openForm();
        fireEvent.click(screen.getByRole('radio', { name: 'Income' }));
        fireEvent.click(
            screen.getByRole('switch', { name: 'Ask me for the amount first' }),
        );
        fill('Name', 'Salary');
        fill('Amount', '30000');
        save();

        expect(sent[0].data).toMatchObject({
            type: 'income',
            ask_amount: true,
        });
    });

    it('cannot save without a name or an amount', () => {
        openForm();
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
        fill('Name', 'Netflix');
        expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
        fill('Amount', '1');
        expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    });

    it('starts from the series when editing', () => {
        openForm(
            recurringSeries({
                id: 'phone',
                name: 'iPhone',
                amount: -300000,
                nextDueOn: '2027-02-05',
                installmentsTotal: 10,
                nextInstallment: 5,
                lastDueOn: '2027-07-05',
            }),
        );

        expect(screen.getByLabelText('Name')).toHaveValue('iPhone');
        expect(screen.getByLabelText('Amount')).toHaveValue('3,000.00');
        expect(screen.getByLabelText('Next date')).toHaveValue('2027-02-05');
        expect(screen.getByLabelText('Next one to pay')).toHaveValue(5);
        expect(
            screen.getByText('Changes apply from the next date on.'),
        ).toBeInTheDocument();
        save();
        expect(sent[0]).toMatchObject({
            method: 'patch',
            url: '/recurring-transactions/phone',
            data: {
                amount: 300000,
                ends: 'installments',
                loaded_next_due_on: '2027-02-05',
                loaded_next_installment: 5,
            },
        });
    });

    it('lets a paused series keep a next date that has passed', () => {
        openForm(recurringSeries({ nextDueOn: '2026-11-15', paused: true }));

        expect(screen.getByLabelText('Next date')).toHaveAttribute(
            'min',
            '2026-11-15',
        );
    });

    it('shows what the server refuses under its field', async () => {
        openForm();
        fill('Name', 'Netflix');
        fill('Amount', '419');
        save();
        await sent[0].refuse({
            next_due_on: 'Choose today or a later date.',
        });

        expect(
            screen.getByText('Choose today or a later date.'),
        ).toBeInTheDocument();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('keeps what was typed when it could not be sent', async () => {
        openForm();
        fill('Name', 'Netflix');
        fill('Amount', '419');
        save();
        await sent[0].fail();

        expect(toast.error).toHaveBeenCalledWith('Could not save. Try again.');
        expect(screen.getByLabelText('Name')).toHaveValue('Netflix');
        expect(onClose).not.toHaveBeenCalled();
    });

    it('says why there is no account to choose', () => {
        const reason = 'You need an account that is not connected to a bank.';

        openForm(null, [account({ banking_connection_id: 'x' })]);
        expect(screen.getByText(reason)).toBeInTheDocument();
        cleanup();

        openForm();
        expect(screen.queryByText(reason)).toBeNull();
    });
});
