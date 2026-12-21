// Who may participate in matching. Pure functions, unit-tested.

export type AccountStatus = 'PENDING' | 'ACTIVE' | 'SUSPENDED';

export interface AssistantEligibility {
  accountStatus: AccountStatus;
  credentialVerifiedAt: Date | null;
  licenceExpiry: Date | null;
}

export type EligibilityResult =
  | { ok: true }
  | { ok: false; code: 'ACCOUNT_PENDING' | 'ACCOUNT_SUSPENDED' | 'CREDENTIAL_UNVERIFIED' | 'LICENCE_EXPIRED'; message: string };

export function checkAssistantEligibility(a: AssistantEligibility, now = new Date()): EligibilityResult {
  if (a.accountStatus === 'SUSPENDED') {
    return { ok: false, code: 'ACCOUNT_SUSPENDED', message: 'Account is suspended' };
  }
  if (a.accountStatus !== 'ACTIVE') {
    return { ok: false, code: 'ACCOUNT_PENDING', message: 'Account is awaiting activation' };
  }
  if (!a.credentialVerifiedAt) {
    return { ok: false, code: 'CREDENTIAL_UNVERIFIED', message: 'Credentials have not been verified yet' };
  }
  if (a.licenceExpiry && a.licenceExpiry.getTime() < now.getTime()) {
    return { ok: false, code: 'LICENCE_EXPIRED', message: 'Licence has expired' };
  }
  return { ok: true };
}

/** True when the licence expires within the warning window (default 30 days). */
export function licenceExpiringSoon(licenceExpiry: Date | null, now = new Date(), windowDays = 30): boolean {
  if (!licenceExpiry) return false;
  const ms = licenceExpiry.getTime() - now.getTime();
  return ms >= 0 && ms <= windowDays * 24 * 3600 * 1000;
}
