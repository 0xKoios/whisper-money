import { useMediaQuery } from '@/hooks/use-media-query';
import { readStoredValue, writeStoredValue } from '@/lib/safe-storage';
import { useCallback, useState, useSyncExternalStore } from 'react';

const STORAGE_KEY = 'recurring-panel-visible';
const HAS_ROOM_QUERY = '(min-width: 1280px)';

const neverChanges = () => () => {};

/**
 * Whether the recurring calendar shows beside the transactions: as the user
 * left it in this browser, and until they choose, wherever there is room.
 */
export function useRecurringPanelVisibility(): [
    visible: boolean,
    setVisible: (visible: boolean) => void,
] {
    const hasRoom = useMediaQuery(HAS_ROOM_QUERY, true);
    const stored = useSyncExternalStore(
        neverChanges,
        () => readStoredValue(STORAGE_KEY),
        () => null,
    );
    // Kept here too, for a browser that stores nothing.
    const [chosen, setChosen] = useState<boolean | null>(null);

    const setVisible = useCallback((visible: boolean) => {
        setChosen(visible);
        writeStoredValue(STORAGE_KEY, String(visible));
    }, []);

    return [
        chosen ?? (stored === null ? hasRoom : stored === 'true'),
        setVisible,
    ];
}
