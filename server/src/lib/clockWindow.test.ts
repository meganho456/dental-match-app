import { describe, it, expect } from 'vitest';
import { nextClockAction, checkClockWindow } from './clockWindow';

const job = {
  type: 'TEMP',
  shiftStart: new Date('2026-12-22T16:00:00Z'),
  shiftEnd: new Date('2026-12-23T00:00:00Z'),
};

describe('QR clock window', () => {
  it('maps match status to clock action', () => {
    expect(nextClockAction('ACCEPTED')).toBe('CLOCK_IN');
    expect(nextClockAction('CLOCKED_IN')).toBe('CLOCK_OUT');
    expect(nextClockAction('PENDING')).toBeNull();
    expect(nextClockAction('COMPLETED')).toBeNull();
  });
  it('allows clock-in from 1h before start until shift end', () => {
    expect(checkClockWindow('CLOCK_IN', job, new Date('2026-12-22T15:30:00Z')).ok).toBe(true);
    expect(checkClockWindow('CLOCK_IN', job, new Date('2026-12-22T23:00:00Z')).ok).toBe(true);
  });
  it('rejects clock-in too early or after the shift', () => {
    const early = checkClockWindow('CLOCK_IN', job, new Date('2026-12-22T14:00:00Z'));
    expect(early.ok).toBe(false);
    if (!early.ok) expect(early.code).toBe('TOO_EARLY');
    const late = checkClockWindow('CLOCK_IN', job, new Date('2026-12-23T01:00:00Z'));
    expect(late.ok).toBe(false);
    if (!late.ok) expect(late.code).toBe('SHIFT_ENDED');
  });
  it('always allows clock-out, never for permanent postings', () => {
    expect(checkClockWindow('CLOCK_OUT', job, new Date('2026-12-23T03:00:00Z')).ok).toBe(true);
    const perm = checkClockWindow('CLOCK_IN', { ...job, type: 'PERMANENT' }, new Date('2026-12-22T16:00:00Z'));
    expect(perm.ok).toBe(false);
    if (!perm.ok) expect(perm.code).toBe('NOT_TEMP');
  });
});
