import {
    useCallback,
    useEffect,
    useRef,
    useState,
    type PointerEvent,
} from 'react';

/** Long enough that a mouse on its way elsewhere doesn't open the sidebar. */
const OPEN_DELAY_MS = 150;

const CLOSE_DELAY_MS = 250;

/** Outside React: a visit remounts the sidebar, often under the mouse. */
let wasPeeking = false;

/** Whether a collapsed sidebar is open over the page. */
export function useSidebarPeekState(open: boolean) {
    const [isPeeking, setIsPeeking] = useState(wasPeeking);
    const setPeeking = useCallback((value: boolean) => {
        wasPeeking = value;
        setIsPeeking(value);
    }, []);

    return { peeking: isPeeking && !open, setPeeking };
}

/** What the sidebar's panel needs to open under the mouse and close after it. */
export function useSidebarPeek({
    canPeek,
    peeking,
    setPeeking,
}: {
    canPeek: boolean;
    peeking: boolean;
    setPeeking: (peeking: boolean) => void;
}) {
    const panel = useRef<HTMLDivElement>(null);
    const timer = useRef<number | undefined>(undefined);

    const closeSoon = useCallback(() => {
        const close = () => {
            // A menu opened from the sidebar lies outside it: wait for it.
            const hasOpenMenu = panel.current?.querySelector(
                '[aria-haspopup][aria-expanded="true"]',
            );

            if (hasOpenMenu || panel.current?.matches(':hover')) {
                timer.current = window.setTimeout(close, CLOSE_DELAY_MS);
            } else {
                setPeeking(false);
            }
        };

        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(close, CLOSE_DELAY_MS);
    }, [setPeeking]);

    // Mounted already open by a visit: the mouse may have left meanwhile.
    useEffect(() => {
        if (peeking) {
            closeSoon();
        }

        return () => window.clearTimeout(timer.current);
    }, [peeking, closeSoon]);

    const onPointerEnter = (event: PointerEvent) => {
        window.clearTimeout(timer.current);

        if (canPeek && event.pointerType === 'mouse') {
            timer.current = window.setTimeout(
                () => setPeeking(true),
                OPEN_DELAY_MS,
            );
        }
    };

    return { ref: panel, onPointerEnter, onPointerLeave: closeSoon };
}
