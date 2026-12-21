import { describe, it, expect } from 'vitest';
import { checkAssistantEligibility, licenceExpiringSoon } from './eligibility';

const now = new Date('2026-12-21T00:00:00Z');
const good = {
  accountStatus: 'ACTIVE' as const,
  credentialVerifiedAt: new Date('2026-12-01T00:00:00Z'),
  licenceExpiry: new Date('2027-06-01T00:00:00Z'),
};

describe('assistant eligibility', () => {
  it('allows an active, verified assistant with a valid licence', () => {
    expect(checkAssistantEligibility(good, now).ok).toBe(true);
  });
  it('blocks pending and suspended accounts', () => {
    expect(checkAssistantEligibility({ ...good, accountStatus: 'PENDING' }, now).ok).toBe(false);
    const r = checkAssistantEligibility({ ...good, accountStatus: 'SUSPENDED' }, now);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe('ACCOUNT_SUSPENDED');
  });
  it('blocks unverified credentials and expired licences', () => {
    const r1 = checkAssistantEligibility({ ...good, credentialVerifiedAt: null }, now);
    expect(r1.ok).toBe(false);
    if (!r1.ok) expect(r1.code).toBe('CREDENTIAL_UNVERIFIED');
    const r2 = checkAssistantEligibility({ ...good, licenceExpiry: new Date('2026-12-20T00:00:00Z') }, now);
    expect(r2.ok).toBe(false);
    if (!r2.ok) expect(r2.code).toBe('LICENCE_EXPIRED');
  });
  it('warns within 30 days of expiry, not before or after', () => {
    expect(licenceExpiringSoon(new Date('2027-01-10T00:00:00Z'), now)).toBe(true);
    expect(licenceExpiringSoon(new Date('2027-03-01T00:00:00Z'), now)).toBe(false);
    expect(licenceExpiringSoon(new Date('2026-12-01T00:00:00Z'), now)).toBe(false);
    expect(licenceExpiringSoon(null, now)).toBe(false);
  });
});
