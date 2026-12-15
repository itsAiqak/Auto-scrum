import { nextStandupDay } from './workday';

describe('nextStandupDay', () => {
  const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes); // Dec 2026: 14th is a Monday

  it("is today's standup until midnight", () => {
    expect(nextStandupDay(at(14, 8))).toBe('2026-12-14');
    expect(nextStandupDay(at(14, 23, 59))).toBe('2026-12-14');
    expect(nextStandupDay(at(15, 0))).toBe('2026-12-15');
    expect(nextStandupDay(at(18, 22))).toBe('2026-12-18'); // Friday evening: still Friday's
  });

  it("is Monday's on weekends", () => {
    expect(nextStandupDay(at(19, 9))).toBe('2026-12-21');
    expect(nextStandupDay(at(20, 8))).toBe('2026-12-21');
  });
});
