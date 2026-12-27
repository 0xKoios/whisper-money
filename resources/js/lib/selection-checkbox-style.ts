/**
 * The table's checkboxes stay out of sight until their row is pointed at,
 * they are reached by keyboard, or anything is ticked (then they all show, to
 * go on ticking). Where nothing can hover they are always there.
 */
export const CHECKBOX_ON_DEMAND =
    '[@media(hover:hover)]:opacity-0 focus-visible:opacity-100 [tr:hover_&]:opacity-100 [table:has([role=checkbox]:not([data-state=unchecked]))_&]:opacity-100';
