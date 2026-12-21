// QR clock-in/out rules. Pure functions, unit-tested.
//
// The clinic displays a short-lived QR token at the location; the assistant
// scans it to clock in/out. A photo of yesterday's code is useless: tokens
// expire in minutes and are single-use.

export const CLOCK_TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const EARLY_CLOCK_IN_MS = 60 * 60 * 1000; // may arrive up to 1h early

export type ClockAction = 'CLOCK_IN' | 'CLOCK_OUT';

export function nextClockAction(status: string): ClockAction | null {
  if (status === 'ACCEPTED') return 'CLOCK_IN';
  if (status === 'CLOCKED_IN') return 'CLOCK_OUT';
  return null;
}

export type ClockWindowResult =
  | { ok: true }
  | { ok: false; code: 'TOO_EARLY' | 'SHIFT_ENDED' | 'NOT_TEMP'; message: string };

export function checkClockWindow(
  action: ClockAction,
  job: { type: string; shiftStart: Date | null; shiftEnd: Date | null },
  now = new Date(),
): ClockWindowResult {
  if (job.type !== 'TEMP') {
    return { ok: false, code: 'NOT_TEMP', message: 'QR clock-in is only for temp shifts' };
  }
  if (action === 'CLOCK_IN' && job.shiftStart && job.shiftEnd) {
    if (now.getTime() < job.shiftStart.getTime() - EARLY_CLOCK_IN_MS) {
      return { ok: false, code: 'TOO_EARLY', message: 'Too early to clock in for this shift' };
    }
    if (now.getTime() > job.shiftEnd.getTime()) {
      return { ok: false, code: 'SHIFT_ENDED', message: 'This shift has already ended' };
    }
  }
  // Clock-out is always allowed once clocked in: late finishes are real.
  return { ok: true };
}
