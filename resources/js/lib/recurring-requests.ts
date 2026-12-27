import { __ } from '@/utils/i18n';
import { toast } from 'sonner';

/**
 * Says so when a `useHttp` request never got an answer or got a broken one.
 * A refusal (422) does not come through here: it resolves, with its messages
 * in the form's `errors`.
 */
export async function orSayItFailed(request: Promise<unknown>): Promise<void> {
    try {
        await request;
    } catch {
        toast.error(__('Could not save. Try again.'));
    }
}
