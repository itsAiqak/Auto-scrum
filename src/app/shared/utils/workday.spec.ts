import { nextStandupDay } from './workday';

describe('nextStandupDay', () => {
  const at = (day: number, hours: number, minutes = 0) => new Date(2026, 11, day, hours, minutes); // Dec 2026: 14th is a Monday

  it("is today's standup until an hour after it starts, then the next workday's", () => {
    expect(nextStandupDay(at(14, 8), '09:30')).toBe('2026-12-14');
    expect(nextStandupDay(at(14, 10, 29), '09:30')).toBe('2026-12-14');
    expect(nextStandupDay(at(14, 10, 30), '09:30')).toBe('2026-12-15');
    expect(nextStandupDay(at(18, 22), '09:30')).toBe('2026-12-21'); // Friday evening: Monday's
  });

  it("is Monday's on weekends", () => {
    expect(nextStandupDay(at(19, 9), '09:30')).toBe('2026-12-21');
    expect(nextStandupDay(at(20, 8), '09:30')).toBe('2026-12-21');
  });
});
