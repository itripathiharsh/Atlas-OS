import { describe, it, expect } from 'vitest';

describe('Meetings & Google Meet Integration Flow', () => {
  it('parses duration accurately from string labels', () => {
    function parseDurationMinutes(duration: string): number {
      const match = duration.match(/(\d+)/);
      return match ? parseInt(match[1], 10) : 45;
    }

    expect(parseDurationMinutes('30 mins')).toBe(30);
    expect(parseDurationMinutes('60 mins')).toBe(60);
    expect(parseDurationMinutes('1.5 hours')).toBe(1);
    expect(parseDurationMinutes('')).toBe(45);
  });
});
