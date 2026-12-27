import { describe, expect, it } from 'vitest';
import { monthDays, shiftMonth } from './recurring-calendar';

describe('monthDays', () => {
    it('starts the month under its weekday, Monday first', () => {
        const january = monthDays('2027-01');

        expect(january).toHaveLength(31);
        expect(january[0]).toEqual({ date: '2027-01-01', column: 5 });
        expect(january[2]).toEqual({ date: '2027-01-03', column: 7 });
        expect(january[3]).toEqual({ date: '2027-01-04', column: 1 });
    });

    it('knows a leap year', () => {
        expect(monthDays('2028-02')).toHaveLength(29);
    });
});

describe('shiftMonth', () => {
    it.each([
        ['2027-12', 1, '2028-01'],
        ['2027-01', -1, '2026-12'],
        ['2027-05', 0, '2027-05'],
    ])('moves %s by %i', (month, by, expected) => {
        expect(shiftMonth(month, by)).toBe(expected);
    });
});
