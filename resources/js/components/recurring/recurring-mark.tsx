import {
    Tooltip,
    TooltipContent,
    TooltipTrigger,
} from '@/components/ui/tooltip';
import { __ } from '@/utils/i18n';
import { Repeat } from 'lucide-react';

/** After the description of a transaction a recurring one recorded. */
export function RecurringMark() {
    return (
        <Tooltip>
            <TooltipTrigger asChild>
                <span
                    role="img"
                    aria-label={__('Recurring')}
                    className="inline-flex size-6 shrink-0 items-center justify-center text-muted-foreground"
                    data-testid="recurring-mark"
                >
                    <Repeat className="size-3.5" aria-hidden />
                </span>
            </TooltipTrigger>
            <TooltipContent>{__('Recurring')}</TooltipContent>
        </Tooltip>
    );
}
