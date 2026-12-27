import { recurringSeries } from '@/lib/recurring.fixture';
import { heldUseHttp, type SentRequest } from '@/lib/use-http-requests.fixture';
import { fireEvent, render, screen } from '@testing-library/react';
import { toast } from 'sonner';
import { beforeEach, expect, it, vi } from 'vitest';
import { RecurringDeleteDialog } from './recurring-delete-dialog';

const sent = vi.hoisted((): SentRequest[] => []);

vi.mock('@inertiajs/react', () => ({
    useHttp: (initial: Record<string, unknown>) => heldUseHttp(sent)(initial),
    router: { on: () => () => {} },
}));
vi.mock('sonner', () => ({ toast: { error: vi.fn() } }));

const onClose = vi.fn();
const onDeleted = vi.fn();
const series = recurringSeries({ id: 'netflix', name: 'Netflix' });

beforeEach(() => {
    sent.length = 0;
    vi.clearAllMocks();
});

function openDialog() {
    render(
        <RecurringDeleteDialog
            series={series}
            onClose={onClose}
            onDeleted={onDeleted}
        />,
    );
}

it('says what stays and what goes, then deletes', async () => {
    openDialog();

    expect(screen.getByText('Delete “Netflix”?')).toBeInTheDocument();
    expect(
        screen.getByText(
            'Transactions already recorded stay. Anything waiting for confirmation is removed.',
        ),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(sent[0]).toMatchObject({
        method: 'delete',
        url: '/recurring-transactions/netflix',
    });
    await sent[0].succeed();

    expect(onDeleted).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
});

it('stays open when it could not delete', async () => {
    openDialog();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await sent[0].fail();

    expect(toast.error).toHaveBeenCalledWith('Could not save. Try again.');
    expect(onClose).not.toHaveBeenCalled();
});
