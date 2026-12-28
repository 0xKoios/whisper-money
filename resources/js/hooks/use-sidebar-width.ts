import {
    useEffect,
    useRef,
    useState,
    type KeyboardEvent,
    type PointerEvent,
} from 'react';

export const SIDEBAR_MIN_WIDTH = 208;
export const SIDEBAR_MAX_WIDTH = 400;
const DEFAULT_WIDTH = 242;
const KEYBOARD_STEP = 16;
const STORAGE_KEY = 'sidebar_width';

const clamp = (width: number) =>
    Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.round(width)));

function readWidth(): number {
    if (typeof window === 'undefined') {
        return DEFAULT_WIDTH;
    }

    try {
        const stored = Number(localStorage.getItem(STORAGE_KEY));

        return stored ? clamp(stored) : DEFAULT_WIDTH;
    } catch {
        return DEFAULT_WIDTH;
    }
}

/** How wide the open sidebar is, in pixels, kept in this browser. */
export function useSidebarWidth() {
    const [width, setWidth] = useState(readWidth);
    const [resizing, setResizing] = useState(false);

    useEffect(() => {
        if (resizing) {
            return;
        }

        try {
            localStorage.setItem(STORAGE_KEY, String(width));
        } catch {
            // Storage is blocked: the width lasts until the next page.
        }
    }, [width, resizing]);

    return { width, setWidth, resizing, setResizing };
}

/** What the sidebar's edge needs to be dragged, or moved with the arrow keys. */
export function useSidebarResize({
    width,
    setWidth,
    setResizing,
}: {
    width: number;
    setWidth: (width: number) => void;
    setResizing: (resizing: boolean) => void;
}) {
    /** The width when the pointer is at the left edge of the window. */
    const offset = useRef<number | null>(null);

    const stop = () => {
        offset.current = null;
        setResizing(false);
    };

    return {
        onPointerDown: (event: PointerEvent) => {
            if (event.button !== 0) {
                return;
            }

            event.currentTarget.setPointerCapture(event.pointerId);
            offset.current = width - event.clientX;
            setResizing(true);
        },
        onPointerMove: (event: PointerEvent) => {
            if (offset.current !== null) {
                setWidth(clamp(offset.current + event.clientX));
            }
        },
        onPointerUp: stop,
        onPointerCancel: stop,
        onDoubleClick: () => setWidth(DEFAULT_WIDTH),
        onKeyDown: (event: KeyboardEvent) => {
            const step = {
                ArrowLeft: -KEYBOARD_STEP,
                ArrowRight: KEYBOARD_STEP,
            }[event.key];

            if (step) {
                event.preventDefault();
                setWidth(clamp(width + step));
            }
        },
    };
}
