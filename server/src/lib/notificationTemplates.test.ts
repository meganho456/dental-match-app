import { describe, it, expect } from 'vitest';
import { notificationCopy, notificationForTransition } from './notificationTemplates';

describe('notification templates', () => {
  it('writes booking copy with clinic and date, no contact details', () => {
    const c = notificationCopy('MATCH_ACCEPTED', {
      clinicName: 'Demo Dental Clinic', shiftStart: new Date('2026-12-22T16:00:00Z'),
    });
    expect(c.title).toContain('booked');
    expect(c.body).toContain('Demo Dental Clinic');
    expect(c.body).not.toContain('@');
  });
  it('routes transitions to the counterparty', () => {
    expect(notificationForTransition('ACCEPTED', 'clinic')?.recipient).toBe('assistant');
    expect(notificationForTransition('WITHDRAWN', 'assistant')?.recipient).toBe('clinic');
    expect(notificationForTransition('CANCELLED', 'clinic')?.recipient).toBe('assistant');
    expect(notificationForTransition('CANCELLED', 'assistant')?.recipient).toBe('clinic');
    expect(notificationForTransition('PENDING', 'assistant')).toBeNull();
  });
});
