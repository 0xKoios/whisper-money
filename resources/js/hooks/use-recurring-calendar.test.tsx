import { recurringEntry, recurringMonth } from '@/lib/recurring.fixture';
import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { useRecurringCalendar } from './use-recurring-calendar';

const fetchJson = vi.hoisted(() => vi.fn());
const props = vi.hoisted(() => ({ recurringWaitingCount: 0 }));

vi.mock('@/lib/fetch-json', () => ({ fetchJson }));
vi.mock('@/hooks/use-locale', () => ({ useLocale: () => 'en-GB' }));
vi.mock('@/hooks/use-media-query', () => ({ useMediaQuery: () => true }));
vi.mock('@inertiajs/react', () => ({
    usePage: () => ({ props }),
    useHttp: (data: unknown) => ({ data, setData: vi.fn(), post: vi.fn() }),
    router: { reload: vi.fn() },
}));

const noMark = () => null;

function WaitingCard() {
    const { waitingCard } = useRecurringCalendar({
        accounts: [],
        categories: [],
        reloadRows: vi.fn(),
        otherMarkOf: noMark,
        compact: false,
        today: '2027-01-15',
    });

    return <div data-testid="place">{waitingCard}</div>;
}

const place = () => screen.getByTestId('place');

beforeEach(() => {
    vi.clearAllMocks();
});

it('keeps the place of what waits until it is known', async () => {
    let answer: (data: unknown) => void = () => {};
    fetchJson.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    props.recurringWaitingCount = 2;
    render(<WaitingCard />);

    expect(place().firstElementChild).toHaveStyle({ height: '168px' });

    await act(async () =>
        answer(
            recurringMonth({
                waiting: [recurringEntry({ id: 'a', status: 'waiting' })],
            }),
        ),
    );
    expect(place()).toHaveTextContent('1 waiting for you');
});

it('keeps no place when nothing waits, or it could not be asked', async () => {
    fetchJson.mockRejectedValue(new Error('offline'));
    props.recurringWaitingCount = 0;
    const { unmount } = render(<WaitingCard />);
    expect(place()).toBeEmptyDOMElement();
    unmount();

    props.recurringWaitingCount = 2;
    render(<WaitingCard />);
    await act(async () => {});
    expect(place()).toBeEmptyDOMElement();
});
