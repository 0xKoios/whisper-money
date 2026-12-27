import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRecurringPanelVisibility } from './use-recurring-panel-visibility';

const KEY = 'recurring-panel-visible';

function screenIsWide(matches: boolean) {
    window.matchMedia = vi.fn().mockReturnValue({
        matches,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }) as unknown as typeof window.matchMedia;
}

const isVisible = () =>
    renderHook(() => useRecurringPanelVisibility()).result.current[0];

beforeEach(() => {
    window.localStorage.clear();
    screenIsWide(true);
});

afterEach(() => {
    vi.restoreAllMocks();
});

describe('useRecurringPanelVisibility', () => {
    it('shows the panel where there is room for it', () => {
        expect(isVisible()).toBe(true);
        expect(window.matchMedia).toHaveBeenCalledWith('(min-width: 1024px)');

        screenIsWide(false);
        expect(isVisible()).toBe(false);
    });

    it('goes by the last choice, whatever the screen', () => {
        window.localStorage.setItem(KEY, 'false');
        expect(isVisible()).toBe(false);

        screenIsWide(false);
        window.localStorage.setItem(KEY, 'true');
        expect(isVisible()).toBe(true);
    });

    it('remembers a choice', () => {
        const { result } = renderHook(() => useRecurringPanelVisibility());
        act(() => result.current[1](false));

        expect(result.current[0]).toBe(false);
        expect(window.localStorage.getItem(KEY)).toBe('false');
    });

    it('still hides where the browser keeps nothing', () => {
        const refuse = () => {
            throw new Error('blocked');
        };
        vi.spyOn(window.localStorage, 'getItem').mockImplementation(refuse);
        vi.spyOn(window.localStorage, 'setItem').mockImplementation(refuse);
        const { result } = renderHook(() => useRecurringPanelVisibility());

        expect(result.current[0]).toBe(true);
        act(() => result.current[1](false));
        expect(result.current[0]).toBe(false);
    });
});
