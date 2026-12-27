/*
 * Month arithmetic for the recurring calendar, on `YYYY-MM` and `YYYY-MM-DD`
 * strings and in UTC, so no time zone can move a day.
 */

function firstOf(month: string, monthsLater = 0): Date {
    const [year, number] = month.split('-').map(Number);

    return new Date(Date.UTC(year, number - 1 + monthsLater, 1));
}

/** The days of a month, each under its weekday's column: Monday is 1. */
export function monthDays(month: string): { date: string; column: number }[] {
    const offset = (firstOf(month).getUTCDay() + 6) % 7;
    const length = Math.round(
        (firstOf(month, 1).getTime() - firstOf(month).getTime()) / 86_400_000,
    );

    return Array.from({ length }, (_, index) => ({
        date: `${month}-${String(index + 1).padStart(2, '0')}`,
        column: ((offset + index) % 7) + 1,
    }));
}

/** The month `by` months later, or earlier when negative. */
export function shiftMonth(month: string, by: number): string {
    return firstOf(month, by).toISOString().slice(0, 7);
}
