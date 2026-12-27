import { recurringEntry } from '@/lib/recurring.fixture';
import { heldUseHttp, type SentRequest } from '@/lib/use-http-requests.fixture';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RecurringWaitingCard } from './recurring-waiting-card';

const sent = vi.hoisted((): SentRequest[] => []);

vi.mock('@inertiajs/react', () => ({
    useHttp: (initial: Record<string, unknown>) => heldUseHttp(sent)(initial),
}));
vi.mock('@/hooks/use-locale', () => ({ useLocale: () => 'en-GB' }));
vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const december = recurringEntry({
    id: 'dec',
    name: 'ChatGPT',
    dueOn: '2026-12-12',
    amount: -70000,
    status: 'waiting',
});
const january = recurringEntry({ ...december, id: 'jan', dueOn: '2027-01-12' });
const onAnswered = vi.fn();

const row = (index: number) => within(screen.getAllByRole('listitem')[index]);
const amountIn = (index: number) =>
    row(index).getByRole('textbox', { name: 'Amount of ChatGPT' });

function type(value: string) {
    fireEvent.change(amountIn(0), { target: { value } });
}

beforeEach(() => {
    sent.length = 0;
    vi.clearAllMocks();
});

describe('RecurringWaitingCard', () => {
    it('is not there when nothing waits', () => {
        const { container } = render(
            <RecurringWaitingCard waiting={[]} onAnswered={onAnswered} />,
        );

        expect(container).toBeEmptyDOMElement();
    });

    it('lists what waits with the usual amount filled in', () => {
        render(
            <RecurringWaitingCard
                waiting={[december, january]}
                onAnswered={onAnswered}
            />,
        );

        expect(screen.getByText('2 waiting for you')).toBeInTheDocument();
        expect(
            screen.getByText('Not counted in your balance or spending yet'),
        ).toBeInTheDocument();
        expect(row(0).getByText('Due 12 Dec 2026')).toBeInTheDocument();
        expect(row(1).getByText('Due 12 Jan 2027')).toBeInTheDocument();
        expect(amountIn(0)).toHaveValue('700.00');
    });

    it('confirms the amount as typed', async () => {
        render(
            <RecurringWaitingCard
                waiting={[december]}
                onAnswered={onAnswered}
            />,
        );
        type('712.50');
        fireEvent.click(row(0).getByRole('button', { name: 'Confirm' }));

        expect(sent[0]).toMatchObject({
            method: 'post',
            url: '/recurring-occurrences/dec/confirm',
            data: { amount: 71250 },
        });
        expect(row(0).getByRole('button', { name: 'Confirm' })).toBeDisabled();
        expect(
            row(0).getByRole('button', { name: 'Skip this one' }),
        ).toBeDisabled();
        expect(onAnswered).not.toHaveBeenCalled();

        await sent[0].succeed();
        expect(onAnswered).toHaveBeenCalledOnce();
        expect(toast.success).toHaveBeenCalledWith('Recorded ChatGPT');
        // Until the list comes back without it, a second click does nothing.
        expect(row(0).getByRole('button', { name: 'Confirm' })).toBeDisabled();
    });

    it('skips', async () => {
        render(
            <RecurringWaitingCard
                waiting={[december]}
                onAnswered={onAnswered}
            />,
        );
        fireEvent.click(row(0).getByRole('button', { name: 'Skip this one' }));

        expect(sent[0].url).toBe('/recurring-occurrences/dec/skip');
        await sent[0].succeed();
        expect(onAnswered).toHaveBeenCalledOnce();
        expect(toast.success).toHaveBeenCalledWith(
            'Skipped ChatGPT, due 12 Dec 2026',
        );
        expect(screen.getByRole('heading')).toHaveFocus();
    });

    it.each(['', '0'])('cannot confirm "%s"', (value) => {
        render(
            <RecurringWaitingCard
                waiting={[december]}
                onAnswered={onAnswered}
            />,
        );
        type(value);

        expect(row(0).getByRole('button', { name: 'Confirm' })).toBeDisabled();
    });

    it('says why an answer was refused, and looks again', async () => {
        render(
            <RecurringWaitingCard
                waiting={[december]}
                onAnswered={onAnswered}
            />,
        );
        fireEvent.click(row(0).getByRole('button', { name: 'Confirm' }));
        await sent[0].refuse({ occurrence: 'This one was already answered.' });

        expect(toast.error).toHaveBeenCalledWith(
            'This one was already answered.',
        );
        expect(onAnswered).toHaveBeenCalledOnce();
    });

    it('keeps the typed amount when it could not be sent', async () => {
        render(
            <RecurringWaitingCard
                waiting={[december]}
                onAnswered={onAnswered}
            />,
        );
        type('712.50');
        fireEvent.click(row(0).getByRole('button', { name: 'Confirm' }));
        await sent[0].fail();

        expect(toast.error).toHaveBeenCalledWith('Could not save. Try again.');
        expect(amountIn(0)).toHaveValue('712.50');
        expect(row(0).getByRole('button', { name: 'Confirm' })).toBeEnabled();
        expect(onAnswered).not.toHaveBeenCalled();
    });
});
