import { destroy } from '@/actions/App/Http/Controllers/Recurring/RecurringTransactionController';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { orSayItFailed } from '@/lib/recurring-requests';
import { type RecurringSeries } from '@/types/recurring';
import { __ } from '@/utils/i18n';
import { useHttp } from '@inertiajs/react';

/** Asks before deleting a series; open while there is one to ask about. */
export function RecurringDeleteDialog({
    series,
    onClose,
    onDeleted,
}: {
    series: RecurringSeries | null;
    onClose: () => void;
    onDeleted: () => void;
}) {
    const { delete: send, processing } = useHttp({});

    if (series === null) {
        return null;
    }

    return (
        <AlertDialog open onOpenChange={(open) => !open && onClose()}>
            <AlertDialogContent>
                <AlertDialogHeader>
                    <AlertDialogTitle>
                        {__('Delete “:name”?', { name: series.name })}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                        {__(
                            'Transactions already recorded stay. Anything waiting for confirmation is removed.',
                        )}
                    </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                    <AlertDialogCancel disabled={processing}>
                        {__('Cancel')}
                    </AlertDialogCancel>
                    <AlertDialogAction
                        variant="destructive"
                        disabled={processing}
                        onClick={(event) => {
                            // Stays open until it is really deleted.
                            event.preventDefault();
                            void orSayItFailed(
                                send(destroy.url(series.id), {
                                    onSuccess: () => {
                                        onDeleted();
                                        onClose();
                                    },
                                }),
                            );
                        }}
                    >
                        {__('Delete')}
                    </AlertDialogAction>
                </AlertDialogFooter>
            </AlertDialogContent>
        </AlertDialog>
    );
}
