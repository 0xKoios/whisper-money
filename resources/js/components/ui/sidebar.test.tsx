import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    Sidebar,
    SidebarProvider,
    SidebarResizeHandle,
    SidebarTrigger,
    useSidebar,
} from './sidebar';

function Shown() {
    return <p data-testid="shown">{useSidebar().state}</p>;
}

function renderSidebar({ defaultOpen = false } = {}) {
    return render(
        <SidebarProvider defaultOpen={defaultOpen}>
            <Sidebar collapsible="icon" variant="inset">
                <SidebarTrigger />
                <Shown />
                <button type="button" aria-haspopup="menu" aria-expanded="false">
                    Account
                </button>
                <SidebarResizeHandle />
            </Sidebar>
        </SidebarProvider>,
    );
}

const panel = () =>
    document.querySelector<HTMLElement>('[data-slot="sidebar-panel"]')!;
const root = () => document.querySelector('[data-slot="sidebar"]');
const shown = () => screen.getByTestId('shown').textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

function hover(pointerType = 'mouse') {
    const event = new MouseEvent('pointerover', { bubbles: true });
    Object.defineProperty(event, 'pointerType', { value: pointerType });
    fireEvent(panel(), event);
}
const leave = () => fireEvent.pointerOut(panel());

const stubDesktop = () =>
    vi.stubGlobal('matchMedia', () => ({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));

describe('a collapsed sidebar under the mouse', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        stubDesktop();
    });

    afterEach(() => {
        // Leaves nothing peeking for the next test.
        if (panel()) {
            leave();
            wait(1000);
        }
        cleanup();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('opens over the page, which keeps the room it had', () => {
        renderSidebar();
        hover();
        wait(300);

        expect(shown()).toBe('expanded');
        expect(root()).toHaveAttribute('data-state', 'collapsed');
        expect(document.cookie).not.toContain('sidebar_state=true');
    });

    it('stays shut when the mouse only passes through', () => {
        renderSidebar();
        hover();
        wait(50);
        leave();
        wait(1000);

        expect(shown()).toBe('collapsed');
    });

    it('closes once the mouse leaves', () => {
        renderSidebar();
        hover();
        wait(300);
        leave();
        wait(1000);

        expect(shown()).toBe('collapsed');
    });

    it('waits for a menu opened from it to close', () => {
        renderSidebar();
        hover();
        wait(300);
        const menu = screen.getByText('Account');
        menu.setAttribute('aria-expanded', 'true');
        leave();
        wait(1000);
        expect(shown()).toBe('expanded');

        menu.setAttribute('aria-expanded', 'false');
        wait(1000);
        expect(shown()).toBe('collapsed');
    });

    it('is pinned open by the toggle', () => {
        renderSidebar();
        hover();
        wait(300);
        fireEvent.click(screen.getByText('Toggle Sidebar'));
        leave();
        wait(1000);

        expect(shown()).toBe('expanded');
        expect(root()).toHaveAttribute('data-state', 'expanded');
    });

    it('collapses at once when unpinned, with the mouse still on it', () => {
        renderSidebar({ defaultOpen: true });
        hover();
        wait(300);
        fireEvent.click(screen.getByText('Toggle Sidebar'));
        wait(1000);

        expect(shown()).toBe('collapsed');
    });

    it('does not open for a finger', () => {
        renderSidebar();
        hover('touch');
        wait(1000);

        expect(shown()).toBe('collapsed');
    });

    it('stays open through a visit that remounts it, then closes if the mouse has gone', () => {
        const { unmount } = renderSidebar();
        hover();
        wait(300);
        unmount();
        renderSidebar();
        expect(shown()).toBe('expanded');

        wait(1000);
        expect(shown()).toBe('collapsed');
    });
});

describe("the sidebar's width", () => {
    const handle = () => screen.getByRole('separator');
    const width = () =>
        document
            .querySelector<HTMLElement>('[data-slot="sidebar-wrapper"]')!
            .style.getPropertyValue('--sidebar-width');
    const pointer = (type: string, clientX: number) =>
        fireEvent(
            handle(),
            new MouseEvent(type, { bubbles: true, clientX, button: 0 }),
        );
    const drag = (from: number, to: number) => {
        pointer('pointerdown', from);
        pointer('pointermove', to);
        pointer('pointerup', to);
    };

    beforeEach(() => {
        localStorage.clear();
        stubDesktop();
        Element.prototype.setPointerCapture = vi.fn();
    });

    afterEach(() => {
        cleanup();
        vi.unstubAllGlobals();
    });

    it('follows the edge as it is dragged, and stops with it', () => {
        renderSidebar({ defaultOpen: true });
        expect(width()).toBe('242px');

        drag(240.4, 290);
        expect(width()).toBe('292px');

        pointer('pointermove', 350);
        expect(width()).toBe('292px');
    });

    it('stays between its narrowest and its widest', () => {
        renderSidebar({ defaultOpen: true });

        drag(242, 5);
        expect(width()).toBe('208px');

        drag(208, 1200);
        expect(width()).toBe('400px');
    });

    it('is kept for the next page', () => {
        const { unmount } = renderSidebar({ defaultOpen: true });
        drag(242, 320);
        unmount();
        renderSidebar({ defaultOpen: true });

        expect(width()).toBe('320px');
    });

    it('goes back to the default on a double click', () => {
        renderSidebar({ defaultOpen: true });
        drag(242, 320);
        fireEvent.doubleClick(handle());

        expect(width()).toBe('242px');
    });

    it('moves with the arrow keys', () => {
        renderSidebar({ defaultOpen: true });
        fireEvent.keyDown(handle(), { key: 'ArrowRight' });

        expect(width()).toBe('258px');
        expect(handle()).toHaveAttribute('aria-valuenow', '258');
    });

    it('cannot be changed on the icon rail', () => {
        renderSidebar();

        expect(screen.queryByRole('separator')).toBeNull();
    });

    it('ignores a stored value that is not a width', () => {
        localStorage.setItem('sidebar_width', 'wide');
        renderSidebar({ defaultOpen: true });

        expect(width()).toBe('242px');
    });
});
