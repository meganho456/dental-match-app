import { describe, it, expect } from 'vitest';
import { checkTransition, MATCH_STATUSES, TRANSITIONS } from './matchStateMachine';

describe('match state machine', () => {
  it('allows the full TEMP lifecycle', () => {
    expect(checkTransition('PENDING', 'ACCEPTED', 'clinic', 'TEMP').ok).toBe(true);
    expect(checkTransition('ACCEPTED', 'CLOCKED_IN', 'assistant', 'TEMP').ok).toBe(true);
    expect(checkTransition('CLOCKED_IN', 'COMPLETED', 'assistant', 'TEMP').ok).toBe(true);
    expect(checkTransition('COMPLETED', 'DISPUTED', 'clinic', 'TEMP').ok).toBe(true);
    expect(checkTransition('DISPUTED', 'COMPLETED', 'admin', 'TEMP').ok).toBe(true);
  });

  it('allows the PERMANENT lifecycle and rejects clock-in', () => {
    expect(checkTransition('PENDING', 'ACCEPTED', 'clinic', 'PERMANENT').ok).toBe(true);
    expect(checkTransition('ACCEPTED', 'PLACED', 'clinic', 'PERMANENT').ok).toBe(true);
    const r = checkTransition('ACCEPTED', 'CLOCKED_IN', 'assistant', 'PERMANENT');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('WRONG_JOB_TYPE');
  });

  it('rejects PLACED for TEMP (completion is COMPLETED, not PLACED)', () => {
    expect(checkTransition('ACCEPTED', 'PLACED', 'clinic', 'TEMP').ok).toBe(false);
    expect(checkTransition('CLOCKED_IN', 'PLACED', 'clinic', 'TEMP').ok).toBe(false);
  });

  it('rejects wrong actors', () => {
    const r = checkTransition('PENDING', 'ACCEPTED', 'assistant', 'TEMP');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('WRONG_ACTOR');
    expect(checkTransition('PENDING', 'WITHDRAWN', 'clinic', 'TEMP').ok).toBe(false);
    expect(checkTransition('ACCEPTED', 'CLOCKED_IN', 'clinic', 'TEMP').ok).toBe(false);
  });

  it('rejects skipped and terminal transitions', () => {
    expect(checkTransition('PENDING', 'CLOCKED_IN', 'assistant', 'TEMP').ok).toBe(false);
    expect(checkTransition('PENDING', 'COMPLETED', 'assistant', 'TEMP').ok).toBe(false);
    for (const terminal of ['DECLINED', 'WITHDRAWN', 'CANCELLED', 'NO_SHOW', 'PLACED'] as const) {
      for (const to of MATCH_STATUSES) {
        expect(checkTransition(terminal, to, 'admin', 'TEMP').ok).toBe(false);
      }
    }
  });

  it('rejects unknown statuses, including legacy CLOCKED_OUT', () => {
    const r = checkTransition('CLOCKED_IN', 'CLOCKED_OUT', 'assistant', 'TEMP');
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('INVALID_STATUS');
    expect(checkTransition('PENDING', 'BOGUS', 'clinic', 'TEMP').ok).toBe(false);
  });

  it('every declared rule is internally consistent', () => {
    for (const [to, rule] of Object.entries(TRANSITIONS)) {
      expect(rule!.from.length).toBeGreaterThan(0);
      expect(rule!.from).not.toContain(to);
    }
  });
});
